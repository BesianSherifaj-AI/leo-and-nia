"""Frozen prefix, forgetting and context limits without inference."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mind
import life


def prompts(c, kind="choose", room=48000, text="Look around."):
    c.update(_kind=kind, _room=room)
    return [m["content"] for m in mind.compose(c, mind.identity(c), text, room)]


class PromptPage(unittest.TestCase):
    def setUp(self):
        mind.clear_pages()
        self.c = {"name": "Leo", "persona": "I like the pond.", "agency": 2, "day": "Sunday",
                  "story": ["09:00 I fed a chicken."], "today": ["09:00 I fed a chicken."],
                  "pages": {"self": "I like stories.", "people": ["Nia plays piano."],
                            "places": ["The pond is outside."], "skills": ["I can sketch birds."]},
                  "past": "I built a bridge last month."}

    def test_guide_and_page_are_equal_across_turn_kinds(self):
        first = prompts(self.c)
        self.assertTrue(self.c["_pageRenewed"])
        self.c.update(clock="09:01:10", private=True, powerFacts="Energy 81", language="Albanian", app="code")
        self.c["story"] += ["09:01 I closed the gate.", "09:02 I sat down."]
        for kind in ("act", "hear", "line", "reply", "code", "site", "memo", "chapter", "review", "togetherReview"):
            head, page, now = prompts(self.c, kind)
            self.assertEqual((head, page), tuple(first[:2]), kind)
            self.assertFalse(self.c["_pageRenewed"], kind)
            self.assertLess(now.index("closed the gate"), now.index("sat down"))
            self.assertNotIn("09:01:10", head + page)
            self.assertIn("Albanian", now)

    def test_renews_only_when_delta_exceeds_limit(self):
        old = prompts(self.c)[1]
        row = lambda i: (f"09:{i + 1:02} I recorded bird {i}. " + "Look, a new bird approached the pond. " * 10).strip()
        self.c["story"] += [row(i) for i in range(5)]
        self.assertEqual(prompts(self.c)[1], old)
        self.c["pages"]["skills"].append("I can play flute.")
        before = prompts(self.c)
        self.assertEqual(before[1], old)
        self.assertIn("play flute", before[2])
        self.c["story"].append(row(5))
        new = prompts(self.c)
        self.assertTrue(self.c["_pageRenewed"])
        self.assertNotEqual(new[1], old)
        self.assertIn("play flute", new[1])
        self.assertNotIn("recorded bird 5", new[2])

    def test_forgetting_and_clear_apply_at_once(self):
        self.assertIn("fed a chicken", prompts(self.c)[1])
        self.c["story"].clear()
        self.c["today"].clear()
        self.c["pages"]["skills"].clear()
        result = "\n".join(prompts(self.c))
        self.assertTrue(self.c["_pageRenewed"])
        self.assertNotIn("fed a chicken", result)
        self.assertNotIn("sketch birds", result)
        self.assertIn("built a bridge", result)

    def test_private_rows_and_private_archive_are_never_on_page(self):
        self.c["story"] += [{"text": "An unlabeled private row.", "private": True},
                            "9:04 You answered your host, private: a hidden answer"]
        self.c["today"] += ["An unlabeled private row."]
        self.c["archive"] = [{"text": "A private archived statement.", "private": True}]
        public = prompts(self.c)
        self.c["private"] = True
        private = prompts(self.c)
        self.assertEqual(public[:2], private[:2])
        for detail in ("An unlabeled private row", "a hidden answer", "A private archived statement"):
            self.assertNotIn(detail, "\n".join(public))
            self.assertIn(detail, private[2])

    def test_uncertain_legacy_private_input_cannot_write_to_page(self):
        self.c.update(private=True, privacyUncertain=True, past="A private inference.",
                      today=["An unlabeled secret."])
        head, page, now = prompts(self.c)
        self.assertFalse(self.c["_pageRenewed"])
        self.assertNotIn("unlabeled secret", head + page)
        self.assertIn("unlabeled secret", now)
        self.c.update(private=False, story=[], today=[])
        self.assertNotIn("private inference", "\n".join(prompts(self.c)))

    def test_day_header_midnight_and_legacy_undated_rows(self):
        self.c.pop("day")
        self.c.update(story=["I made a cart.", "— Sunday —", "I found some clay."], today=[], clock="23:59:50")
        old = prompts(self.c)[1]
        self.assertIn("Earlier event: I made a cart.", old)
        self.assertIn("TODAY, in your own words\nI found some clay.", old)
        self.assertLess(old.index("About me"), old.index("People"))
        self.assertLess(old.index("Earlier life"), old.index("TODAY"))
        self.c["clock"] = "00:00:01"
        prompts(self.c)
        self.assertTrue(self.c["_pageRenewed"])
        self.c["story"] += ["— Monday —", "I learnt a new song."]
        self.assertIn("I learnt a new song", prompts(self.c)[1])
        self.assertTrue(self.c["_pageRenewed"])

    def test_twenty_residents_and_restart(self):
        crew = [{**deepcopy(self.c), "name": f"Resident {i}", "story": [f"I am resident {i}."], "today": []}
                for i in range(20)]
        saved = [prompts(c)[:2] for c in crew]
        self.assertEqual(len({guide for guide, _ in saved}), 20)
        self.assertEqual(len({page for _, page in saved}), 20)
        for c, first in zip(reversed(crew), reversed(saved)):
            self.assertEqual(prompts(c)[:2], first)
            self.assertFalse(c["_pageRenewed"])
        mind.clear_pages()
        for c, first in zip(crew, saved):
            self.assertEqual(prompts(c)[:2], first)
            self.assertTrue(c["_pageRenewed"])

    def test_multimodal_text_is_all_retained_and_limits_are_strict(self):
        picture = {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,AA=="}}
        parts = [picture, {"type": "text", "text": "First observation."},
                 {"type": "text", "text": "Second observation with ë."}]
        head, page, now = prompts(self.c, "togetherReview", text=parts)
        self.assertEqual(now[1], picture)
        self.assertIn("RIGHT NOW", now[-1]["text"])
        self.assertIn("First observation.\nSecond observation with ë.", now[-1]["text"])
        self.assertNotIn("base64", head + page)
        self.c.update(linux={"input": "linux"}, persona="I enjoy long walks by the pond. " * 20)
        long = "This entire sentence remains whole.\n" * 600 + "Final measured output."
        for room in (4096, 48000):
            for kind in ("choose", "line", "code", "site"):
                head, page, now = prompts(self.c, kind, room, text=long)
                self.assertLessEqual(len(head), 9000)
                self.assertIn("Final measured output.", now)
                self.assertTrue(set(now.splitlines()) - {"This entire sentence remains whole."})
                if room < 7000:
                    self.assertLess(len(head + page + now), 7000)
                if kind == "code":
                    self.assertLess(len(head + now), 6000)
                self.assertLessEqual(len(now), 7000 if kind == "line" else 11000)
                if kind == "choose":
                    self.assertLessEqual(len(head + page + now), mind.ACTING)

    def test_clip_keeps_whole_words_and_repairs_encoding(self):
        self.assertEqual(mind.clip("blue orange yellow", 13), "blue orange…")
        self.assertEqual(mind.clip("nj\u00c3\u00ab fjal\u00c3\u00ab\ufffd", 30), "një fjalë")

    def test_linux_receipt_examples_and_task_share_the_budget(self):
        receipt = ["First receipt line.", *(f"Receipt row {i} was observed." for i in range(95)), "Final receipt line."]
        self.c.update(persona="I collect stories and study the stars. " * 11, channel="Room",
                      linux={"input": "linux", "pc": "leo", "state": "on", "text": "\n".join(receipt),
                             "installed": True, "internet": True, "user": "leo", "freeDisk": 1210, "hasPassword": True},
                      task="Open the terminal and report the result of the requested command.",
                      powerFacts="energy 42 focus 65", image="data:image/jpeg;base64,AA==",
                      attention={"detail": [f"Sensory observation {i}. " * 15 for i in range(4)]})
        sent = []

        def fake(messages, schema, **options):
            sent.append(messages)
            return {"do": "leave"}

        with patch.object(life.inference, "room", return_value=48000), patch.object(life.inference, "decide", fake), \
             patch.object(life.inference, "warm"):
            life.think("code", self.c)
            self.c["story"] += [f"09:0{i} I recorded bird {i}. " + "A bird looked for water. " * 16 for i in range(1, 6)]
            life.think("code", self.c)
        self.assertEqual(sent[0][:2], sent[1][:2])
        head = sent[1][0]["content"]
        body = sent[1][2]["content"]
        last = "\n".join(p["text"] for p in body if p["type"] == "text")
        self.assertLess(len(head + last), 6000)
        self.assertIn("First receipt line.", last)
        self.assertIn("Final receipt line.", last)
        self.assertRegex(last, r"\[\d+ output line\(s\) left out\]")
        self.assertIn(self.c["task"], last)
        self.assertIn("energy 42 focus 65", last)
        for op in ("run command", "open what", "search words", "read url", "terminal lines", "windows", "click x y", "type text", "key keys", "bring path"):
            self.assertIn("\n" + op, last)


if __name__ == "__main__":
    unittest.main()
