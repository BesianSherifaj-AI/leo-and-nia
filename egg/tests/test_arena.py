from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import abilities
import ability_arena as arena
import act
from audience import Audience


class Arena(unittest.TestCase):
    def test_small_menu(self):
        self.assertLessEqual(len(arena.SUMMARY), 160)
        self.assertEqual(abilities.summary().count(arena.SUMMARY), 1)
        self.assertFalse(arena.menu({}))
        self.assertIn('plan STANCE', arena.menu({'arena': {'game': 'boxing', 'phase': 'play'}}))
        self.assertNotIn('plan STANCE', arena.menu({'arena': {'game': 'chess', 'phase': 'play'}}))
        self.assertEqual(set(arena.HELP), set(arena.GAMES.split()))
        for riding in [False, True]:
            rows = act.steps_schema(dict(people=['Nia'], riding=riding), listed=True)['anyOf']
            opts = [r['properties'] for r in rows if 'arena' in r['properties']['do']['enum']]
            self.assertEqual(opts[0]['command']['maxLength'], 220)

    def test_chat(self):
        rows = []
        audience = Audience(lambda k, a: rows.append((k, a)))
        for cmd in ['!game tennis', '!cheer Leo']:
            self.assertEqual(audience.handle('Guest', cmd), 'arena')
            self.assertEqual(rows[-1][1]['idea'], cmd)
        self.assertEqual(audience.handle('Other', '!game'), 'game')


if __name__ == '__main__':
    unittest.main()
