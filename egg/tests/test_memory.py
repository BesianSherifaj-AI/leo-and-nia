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
