import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import mind


class MemoryPromptTests(unittest.TestCase):
    def test_sections_have_stable_order_and_keep_now_separate(self):
        text = mind.story({
            "lastMinutes": ["09:12 checked the door"],
            "today": ["09:00 visited the garden"],
            "long": [{"text": "I learned the north path."}],
            "past": "I built a small bridge last month.",
            "archive": [{"text": "08:00 promised Nia a pond visit.", "at": 1}],
        }, 2200)
        self.assertLess(text.index("LAST MINUTES"), text.index("TODAY"))
        self.assertLess(text.index("TODAY"), text.index("LONG MEMORY"))
        self.assertLess(text.index("LONG MEMORY"), text.index("RIGHT NOW"))
        self.assertIn("promised Nia", text)
        self.assertIn("I learned the north path", text)

    def test_legacy_history_and_prompt_budget_still_fit(self):
        legacy = mind.story({"story": [f"09:{i % 60:02d} History row {i} " + "waves" * 30 for i in range(300)], "past": "older notes"}, 900)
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
            for limit in (900, 2600, 48000):
                prompt = mind.story(context, limit)
                self.assertLessEqual(len(prompt), limit + 100)

    def test_provably_stale_location_and_holding_claims_are_hidden_without_editing_memory(self):
        context = {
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
        prompt = mind.story(context, 2600)
        self.assertNotIn("hold the red apple", prompt)
        self.assertNotIn("standing outside by the old oak", prompt)
        self.assertIn("You drew a blue bridge", prompt)
        self.assertEqual(repr(context), original)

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
