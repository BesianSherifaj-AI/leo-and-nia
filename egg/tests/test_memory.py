import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import mind


class MemoryPromptTests(unittest.TestCase):
    def setUp(self):
        mind.clear_pages()

    def compose(self, memory, room):
        c = {"name": "Leo", "agency": 2, "_kind": "choose", "_room": room, **memory}
        return [m["content"] for m in mind.compose(c, mind.identity(c), "Look.", room)]

    def test_sections_have_stable_order_and_keep_now_separate(self):
        head, page, now = self.compose({
            "lastMinutes": ["09:12 checked the door"],
            "today": ["09:00 visited the garden"],
            "long": [{"text": "I learned the north path."}],
            "past": "I built a small bridge last month.",
            "archive": [{"text": "08:00 promised Nia a pond visit.", "at": 1}],
        }, 48000)
        self.assertLess(page.index("Earlier life"), page.index("TODAY"))
        self.assertLess(page.index("visited the garden"), page.index("checked the door"))
        self.assertIn("I learned the north path", page)
        self.assertIn("promised Nia", now)
        self.assertIn("RIGHT NOW", now)
        self.assertNotIn("RIGHT NOW", head + page)
        self.assertNotIn("promised Nia", head + page)

    def test_legacy_history_and_prompt_budget_still_fit(self):
        _, legacy, _ = self.compose({"story": [f"09:{i % 60:02d} History row {i} " + "waves" * 30 for i in range(300)], "past": "older notes"}, 4096)
        self.assertIn("History row 299", legacy)
        self.assertNotIn("History row 0", legacy)
        self.assertLessEqual(len(legacy), 1000)

    def test_full_memory_sections_stay_bounded_across_sixty_days(self):
        for day in range(60):
            context = {
                "lastMinutes": [f"09:{i % 60:02d} day{day} recent event {i} " + "x" * 180 for i in range(160)],
                "today": [f"10:{i % 60:02d} day{day} today event {i} " + "y" * 180 for i in range(24)],
                "long": [{"text": f"day{day} retained learning {i} " + "z" * 180} for i in range(40)],
                "pages": {"self": "s" * 800, "people": ["p" * 220] * 12, "places": ["q" * 220] * 12, "skills": ["r" * 220] * 12},
                "archive": [{"text": f"day{day} archive recall {i} " + "a" * 580} for i in range(5)],
                "past": "h" * 4600,
            }
            for room, limit in ((4096, 7000), (9500, 10500), (48000, 10500)):
                head, page, now = self.compose({"day": day, **context}, room)
                self.assertLess(len(head + page + now), limit)
                self.assertIn(f"day{day} archive recall", now)
                self.assertIn(f"day{day} recent event", page)

    def test_provably_stale_location_and_holding_claims_are_hidden_without_editing_memory(self):
        context = {
            "name": "Leo",
            "where": "You are standing inside the Egg. It is Monday, morning. Your hands are empty.",
            "lastMinutes": ["09:00 You hold the red apple in your right hand.",
                            "09:01 You are standing outside by the old oak.",
                            "09:02 You are standing inside the Egg.",
                            "09:03 You drew a blue bridge."],
            "today": ["09:00 You hold the red apple in your right hand.", "09:03 You drew a blue bridge."],
            "long": [{"text": "You are standing outside by the old oak."}],
            "pages": {"self": "You hold the red apple in your right hand.",
                      "places": ["You are standing outside by the old oak."]},
            "past": "You are standing outside by the old oak. You drew a blue bridge.",
        }
        original = repr(context)
        mind.clear_pages()
        read = lambda: "\n".join(m["content"] for m in mind.compose(context, mind.identity(context), "Look around.", 48000)[1:])
        prompt = read()
        self.assertNotIn("hold the red apple", prompt)
        self.assertNotIn("standing outside by the old oak", prompt)
        self.assertIn("You drew a blue bridge", prompt)
        self.assertEqual(repr(context), original)
        # What happens after the page was written follows the same rule, and the page itself stays the same.
        context["lastMinutes"] += ["09:04 You hold the green cup in your left hand.", "09:05 You fed the hen."]
        later = read()
        self.assertNotIn("green cup", later)
        self.assertIn("You fed the hen", later)
        self.assertEqual(later.split("SINCE THEN")[0], prompt.split("SINCE THEN")[0])

    def test_quiet_review_uses_own_rows_and_has_no_action_fields(self):
        seen = {}

        def ask(voice, text, schema, **options):
            seen.update(text=text, schema=schema, options=options)
            return {"keep": ["I will return to the pond."], "change": ["I learned the water is shallow."],
                    "letGo": ["I guessed the water was deep."]}

        result = act.memory("review", {"rows": ["09:05 I visited the pond."]}, "voice", ask)
        self.assertIn("09:05 I visited the pond", seen["text"])
        self.assertIn("letGo", seen["schema"]["properties"])
        self.assertEqual(result["keep"], ["I will return to the pond."])
        self.assertEqual(result["change"], ["I learned the water is shallow."])
        self.assertNotIn("steps", result)


if __name__ == "__main__":
    unittest.main()
