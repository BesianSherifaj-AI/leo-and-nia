from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import resident
import ability_draw


class SleepTabletTest(unittest.TestCase):
    def context(self):
        return dict(agency=2, explicitPause=True, available=["nap", "draw", "rest"],
                    activityNames={"nap":"sleep", "rest":"nothing", "draw":"drawing or painting"},
                    targetsByActivity={"draw":["tablet", "whiteboard"]}, drawNote="Draw targets: tablet.")

    def test_pause_names_minutes_and_draw_target_are_required(self):
        c = self.context()
        schema = act.steps_schema(c)
        self.assertIn("sleep", act.available(c))
        self.assertIn("rest awake", act.available(c))
        self.assertIn("tablet", act._activities(c))
        self.assertIn("start sleep is the only real sleep", act._activities(c))
        self.assertTrue(resident._fits(dict(do="start", activity="sleep", minutes=1), schema))
        self.assertFalse(resident._fits(dict(do="start", activity="sleep"), schema))
        self.assertFalse(resident._fits(dict(do="start", activity="draw"), schema))
        self.assertTrue(resident._fits(dict(do="start", activity="draw", target="tablet"), schema))
        self.assertIn(c["drawNote"], act._activities(c, ["drawing or painting"], "with"))

    def test_only_rest_has_no_empty_enum_and_keeps_minutes_help(self):
        c = dict(agency=2, explicitPause=True, available=["rest"], activityNames={"rest":"nothing"})
        rows = act.steps_schema(c, listed=True)["anyOf"]
        self.assertFalse(any(any(v == [] for v in row.get("properties", {}).values() if isinstance(v, dict)) for row in rows))
        self.assertIn("For start rest awake include minutes (1–30, or 0 to stay indefinitely).", act._activities(c))

    def test_tablet_surface_limits_place(self):
        c = dict(surface="tablet", surfacePlace="tablet")
        _, _, options, _ = ability_draw.request(c)
        self.assertEqual(options["place"]["enum"], ["tablet"])

    def test_choice_draw_target_is_optional_but_step_target_is_required(self):
        c = self.context()
        fields = {"do": act.one(["drawing or painting"]), "target": act.one(["tablet", "whiteboard"])}
        branch = act.choice_schema(c, fields)["anyOf"][0]
        self.assertNotIn("target", branch["required"])
        rows = act.steps_schema(c, listed=True)["anyOf"]
        draw = next(row for row in rows if row.get("properties", {}).get("activity", {}).get("enum") == ["draw"])
        self.assertIn("target", draw["required"])

    def test_prompt_has_sleep_tablet_and_host_words(self):
        self.assertIn('come here', act.RULES)
        self.assertIn('Me and here in it mean your host, the person named You: "come here" is go to You.', act.ORDER)
        self.assertIn('sleep (real sleep, eyes shut)', act.RULES)
        self.assertIn('rest awake (a pause, no sleep)', act.RULES)


if __name__ == "__main__":
    unittest.main()
