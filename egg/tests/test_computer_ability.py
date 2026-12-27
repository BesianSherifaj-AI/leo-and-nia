import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_computer as pc
import manual


class DesktopAbility(unittest.TestCase):
    def test_window_scoped_help_and_choices(self):
        self.assertLessEqual(len(pc.MENU), 160)
        self.assertEqual(len(set(pc.APPS)), 28)
        self.assertIn('table', pc.app_name(lambda names: names))
        self.assertIn('SUM', manual.program('table'))
        self.assertNotIn('pc.window', manual.program('table'))
        self.assertIn('pc.window', manual.program('code'))
        self.assertIn('send Name', manual.program('messages'))


if __name__ == '__main__':
    unittest.main()
