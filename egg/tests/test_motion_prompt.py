"""No inference. Check stable, bounded evidence delivery across context sizes."""
from copy import deepcopy
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mind


class Timeline(unittest.TestCase):
    def setUp(self):
        mind.clear_pages()

    def test_same_prefix_across_eyes_and_residents(self):
        values = [mind.identity(dict(agency=2, name=a, peer=b)) for a, b in (("Leo", "Nia"), ("Nia", "Leo"))]
        tail = [v.split("\n\n", 1)[1] for v in values]
        self.assertIn(mind.CONTROLS, os.path.commonprefix(tail))
        self.assertIn(mind.CUES, os.path.commonprefix(tail))
        self.assertIn("You are Leo.", values[0])
        self.assertIn("You are Nia.", values[1])

    def test_a_sheet_and_measured_changes_share_one_turn(self):
        c = dict(agency=2, name="Leo", story=["Earlier, heard a sound."],
                 motion=dict(legend="6 eye views", during=True, lines=["Nia entered.", "Basketball fell."], recheck=True))
        picture = dict(type="image_url", image_url={"url": "data:image/jpeg;base64,AA=="})
        content = [picture, dict(type="text", text="Current task")]
        original = deepcopy((c, content))
        for room in (4096, 13000, 48000):
            head, page, body = mind.compose(c, mind.identity(c), content, room)
            self.assertNotIn("Nia entered", head["content"])
            before, only, now = body["content"]
            self.assertIn("heard a sound", page["content"])
            self.assertIn("SINCE THEN", before["text"])
            self.assertEqual(only, picture)
            self.assertIn("6 eye views", now["text"])
            self.assertIn("While you were thinking", now["text"])
            self.assertIn("not carried out", now["text"])
            self.assertLess(now["text"].index("Nia entered"), now["text"].index("Basketball fell"))
            self.assertTrue(now["text"].endswith("Current task"))
        self.assertEqual(original, (c, content))

    def test_no_phantom_sheet_and_bounded_list(self):
        c = dict(name="Nia", motion=dict(legend="Imaginary image", lines=["S" * 300 for _ in range(80)]))
        for room, cap in ((4096, 4), (48000, 8)):
            now = mind.compose(c, mind.identity(c), "Test", room)[2]["content"]
            self.assertNotIn("Imaginary", now)
            added = len("SINCE THEN\nRIGHT NOW\nYou live with nobody else yet.\n")
            self.assertLessEqual(len(now), cap * 161 + 40 + added)
            self.assertTrue(now.endswith("Test"))


if __name__ == "__main__":
    unittest.main()
