"""Exercise wardrobe discovery and command parsing without a live model."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_wear
import act
import resident
import express

class Mirror(unittest.TestCase):
    def test_one_line_and_details(self):
        self.assertLessEqual(len(ability_wear.MENU), 160)
        for near in (False, True):
            context=dict(agency=2, name="Leo", source="host", must=True, outfit="casual")
            if near:
                context["wardrobe"]=dict(contents="tee jeans shirt", weather="rain")
            step=dict(do="wardrobe", command="design lake tee long" if near else "open")
            def ask(system, prompt, schema, **options):
                self.assertEqual("At the wardrobe mirror." in prompt, near)
                answer=dict(steps=[step], then="finished")
                self.assertTrue(resident._fits(answer, schema))
                return answer
            result=resident.turn("act",context,"",ask,express.read)
            self.assertEqual(result["steps"], [step])

if __name__=="__main__":
    unittest.main()
