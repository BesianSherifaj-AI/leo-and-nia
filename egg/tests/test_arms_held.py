"""A body pose names at least one part and may leave out the others."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import mind
import repair
import resident


class HeldArmsSchema(unittest.TestCase):
    def test_body_pose_fields_are_optional_and_both_arms_comes_first(self):
        schema = act.steps_schema({"people": ["You"], "small": [], "rides": [], "places": []}, listed=True)
        body = next(row for row in schema["anyOf"] if row["properties"]["do"].get("enum") == ["body"])
        short = {"do": "body", "poses": [{"both_arms": "up"}]}
        full = {"do": "body", "poses": [{"right_arm": "up", "left_arm": "rest", "fingers": "open", "head": "straight", "lean": "none", "legs": "stand", "tenths": 6}]}
        self.assertTrue(resident._fits(short, body))
        self.assertTrue(resident._fits(full, body))
        self.assertFalse(resident._fits({**short, "poses": [{"right_arm": "wavey"}]}, body))
        self.assertLess(len(json.dumps(short)), 60)
        forms = body["properties"]["poses"]["items"]["anyOf"]
        self.assertEqual([row["required"] for row in forms], [[part] for part in act.POSE])
        self.assertEqual(forms[0]["required"], ["both_arms"])
        # The real model ticks such boxes at random. rest is how arms come down.
        self.assertEqual(set(body["properties"]), {"do", "poses"})
        for text in (act.RULES, mind.MOVEMENT, mind.SMALL_MOVEMENT):
            self.assertNotIn("relax true", text)
            self.assertIn("both_arms", text)
            self.assertIn("hold hand at exact height", text)
            self.assertNotIn("hold true", text)

    def test_every_pose_names_a_part(self):
        # The first three are word for word what the real model sent when every part was optional.
        schema = act.steps_schema({"people": ["You"], "small": [], "rides": [], "places": []}, listed=True)
        body = next(row for row in schema["anyOf"] if row["properties"]["do"].get("enum") == ["body"])
        for poses in ([{"tenths": 10}], [{"tenths": 5}, {"left_arm": "rest"}], [{"tenths": 4}, {"tenths": 4}], [{}]):
            for check in (resident._fits, repair._fits):
                self.assertFalse(check({"do": "body", "poses": poses}, body), (check.__module__, poses))
        parts = {"right_arm": "up", "left_arm": "rest", "fingers": "fist", "head": "up", "lean": "none", "legs": "stand"}
        names = list(parts)
        for bits in range(1, 2 ** len(names)):
            pose = {k: parts[k] for i, k in enumerate(names) if bits >> i & 1}
            fitting = [row for row in body["properties"]["poses"]["items"]["anyOf"] if resident._fits(pose, row)]
            self.assertEqual(len(fitting), 1, pose)
            step = {"do": "body", "poses": [pose]}
            self.assertEqual(repair._normalize_value(step, body, False), step)


if __name__ == "__main__":
    unittest.main()
