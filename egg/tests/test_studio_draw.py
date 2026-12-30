"""Drawing prompt and checked replies, entirely offline."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hands
import resident


class StudioTest(unittest.TestCase):
    def test_brush_commands_and_opacity_fit_the_drawing_contract(self):
        rules, task, fields, _ = hands.request("stroke", dict(studio="empty",
            brushes=[dict(name="Soft blue", tool="marker", color="#4169e1", width=3, opacity=.35)]))
        self.assertIn("save brush", rules)
        self.assertIn("Soft blue", task)
        marks = [dict(d="save brush", part="Soft blue", tool="marker", color="royalblue", width=3, opacity=.35),
                 dict(d="line 10 20 40 20", brush="Soft blue", opacity=0),
                 dict(d="group", group=[dict(d="line 20 30 40 30", brush="Soft blue")])]
        self.assertTrue(resident._fits(marks, fields["strokes"]))
        self.assertEqual(hands.checked("stroke", dict(strokes=marks))["strokes"][1]["brush"], "Soft blue")
        legacy = hands.request("stroke", {})[2]["strokes"]["items"]
        self.assertNotIn("opacity", legacy["required"])
        self.assertTrue(resident._fits(.5, legacy["properties"]["opacity"]))

    def test_forms_and_safety(self):
        rules, task, fields, options = hands.request("stroke", dict(studio="empty", subject="line"))
        self.assertIn("150", rules)
        self.assertIn("4500", task)
        self.assertEqual(fields["strokes"]["maxItems"], 24)
        marks = [dict(d="M12 14h20", color="#0ec6ad", opacity=.4, pressure=[.7, 1.2], width=.35)] * 12
        self.assertTrue(resident._fits(marks, fields["strokes"]))
        self.assertFalse(resident._fits([dict(d="circle 3 4 1", opacity=9)], fields["strokes"]))
        self.assertEqual(hands.checked("stroke", dict(strokes=marks))["strokes"], marks)
        self.assertEqual(hands.request("stroke", {})[2]["strokes"]["maxItems"], 3)
        self.assertGreater(options["tokens"], 460)

    def test_two_images_and_contact_permission(self):
        got = []
        def ask(system, content, schema, **kwargs):
            got.extend(content)
            return dict(see="A line.", strokes=[dict(d="M12 14h20")], then="finished")
        image = "data:image/jpeg;base64,AA=="
        result = resident.turn("stroke", dict(name="Nia", peer="Leo", studio="new sheet", subject="a line",
            agency=2, vision=True, image=image, reference=image, source="self"), "", ask, lambda t: None)
        self.assertEqual([p["type"] for p in got], ["image_url", "image_url", "text"])
        self.assertEqual(result["strokes"][0]["d"], "M12 14h20")


if __name__ == "__main__":
    unittest.main()
