"""Compare both expanded runtime tables, including every nested rule and pattern."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from egg.public_view import _SCHEMA, public_view


class PublicSchema(unittest.TestCase):
    def test_browser_and_relay_hold_identical_rules(self):
        # public-view.js expands the imported rules when the module loads.
        js = """
          import './public-view.js'
          import schema from './public-schema.js'
          process.stdout.write(JSON.stringify(schema))
        """
        browser = subprocess.check_output(
            ["node", "--input-type=module", "-e", js],
            cwd=Path(__file__).resolve().parents[1] / "web",
        )
        self.assertEqual(json.loads(browser), _SCHEMA)

    def test_relay_preserves_public_fields_and_rejects_neighbouring_secrets(self):
        for kind, body, expected in [
            ('A', {'snap': {'voiceCut': {'Nia': 4, 'Leo': 'SECRET', 'You': {'words': 'SECRET'}},
                            'session': 'SECRET', 'heard': {'ref': 4, 'text': 'SECRET'}}},
                  {'snap': {'voiceCut': {'Nia': 4}}}),
            ('A', {'snap': {'people': {
                'Leo': {'action': {'op': 'muscle', 'muscle': 'biceps', 'muscleIndex': 6, 'muscleLevel': .82, 'level': .82,
                                   'side': 'both', 'text': 'SECRET'}},
                'Nia': {'action': {'op': 'muscle', 'muscle': 'SECRET', 'muscleIndex': 'SECRET', 'muscleLevel': {'x': 'SECRET'}}}
            }}}, {'snap': {'people': {
                'Leo': {'action': {'op': 'muscle', 'muscleIndex': 6, 'muscleLevel': .82, 'side': 'both'}},
                'Nia': {'action': {'op': 'muscle'}}
            }}}),
            ('A', {'snap': {
                'engine': {'label': 'Manual'}, 'clothPanel': {'rev': 1, 'broken': [3]},
                'events': [{'kind': 'thanks', 'text': 'Sam'}, {'kind': 'chat', 'text': 'SECRET'}],
                'people': {'Leo': {'joints': {'eyeYaw': 4, 'other': 'SECRET'}}},
                'cast': {'Leo': {'look': {'face': [.2], 'wear': {'colours': {'cap': '#123456'}}}}},
                'phoneDisplays': {'one': {'buzz': 1, 'image': 'SECRET'}},
                'work': {'solids': {'draft': {'name': 'SECRET'}, 'arch': {'name': 'Arch'}}},
                'musicKeys': [{'source': '123.4'}, {'source': 'SECRET'}]
            }}, {'snap': {
                'engine': {'label': 'Manual'}, 'clothPanel': {'rev': 1, 'broken': [3]},
                'events': [{'kind': 'thanks', 'text': 'Sam'}, {'kind': 'chat'}],
                'people': {'Leo': {'joints': {'eyeYaw': 4}}},
                'cast': {'Leo': {'look': {'face': [.2], 'wear': {'colours': {'cap': '#123456'}}}}},
                'phoneDisplays': {'one': {'buzz': 1}}, 'musicKeys': [{'source': '123.4'}, {}],
                'work': {'solids': {'arch': {'name': 'Arch'}}}
            }}),
            ('S', {'host': {'damaged': ['Damaged entry', 'SECRET']}}, {'host': {'damaged': ['Damaged entry']}}),
            ('P', {'host': {'phone': {'call': {'next': 4, 'lines': ['SECRET']}}}},
                  {'host': {'phone': {'call': {'next': 4, 'lines': []}}}}),
            ('H', {'note': 'Ask recorded in chat only. Mind is offline. Connect a model and send again for a reply.'},
                  {'note': 'Ask recorded in chat only. Mind is offline. Connect a model and send again for a reply.'}),
        ]:
            with self.subTest(kind=kind):
                self.assertEqual(json.loads(public_view(kind, json.dumps(body))), expected)


    def test_contact_pose_survives_without_private_data(self):
        pad = {'x': -5.7, 'y': .79, 'z': 1.1, 'weight': 1}
        left = {'keyed': 1, 'seatedKeys': True, 'keyNormal': {'x': 0, 'y': -1, 'z': 0},
                'pads': {'index': pad}}
        right = {'gripAxis': {'x': .1, 'y': -.9, 'z': 0, 'weight': .8}}
        payload = {'snap': {'people': {'Leo': {'motor': {
            'left': {**left, 'text': 'SECRET', 'pads': {
                'index': {**pad, 'text': 'SECRET', 'pressWeight': 2}, 'extra': pad}},
            'right': {**right, 'seatedKeys': 'SECRET', 'keyed': True},
        }, 'handActivity': {'left': 'SECRET'}}}}}
        expected = {'snap': {'people': {'Leo': {'motor': {'left': left, 'right': right}}}}}
        self.assertEqual(json.loads(public_view('A', json.dumps(payload))), expected)

    def test_tool_approach_and_look_survive_without_private_data(self):
        point = {'x': 1, 'y': 2, 'z': 3}
        person = {'face': {'breathDepth': .8, 'gaze': {**point, 'peer': 'Nia'}},
                  'action': {'op': 'cook', 'spoon': {'tip': point, 'grip': point}, 'came': True, 'bowed': .1},
                  'motor': {'approach': {'x': .1, 'yaw': .2}, 'boardWork': .5,
                            'left': {'stick': {**point, 'instrument': 'drums'}},
                            'right': {'nib': {'tip': point, 'upright': True, 'pads': {'thumb': point}}}}}
        send = lambda p: json.loads(public_view('A', json.dumps({'snap': {'people': {'Leo': p}}})))['snap']['people']['Leo']
        self.assertEqual(send(person), person)
        noisy = json.loads(json.dumps(person))
        noisy['face'].update(breathDepth='SECRET', gaze={'peer': ['SECRET']})
        noisy['action'].update(came='SECRET', bowed='SECRET', spoon={'tip': 'SECRET', 'text': 'SECRET'})
        noisy['motor'].update(approach={'x': 'SECRET', 'text': 'SECRET'}, boardWork='SECRET',
                              left={'stick': {'instrument': 'SECRET', 'text': 'SECRET'}})
        self.assertNotIn('SECRET', json.dumps(send(noisy)))


if __name__ == '__main__':
    unittest.main()
