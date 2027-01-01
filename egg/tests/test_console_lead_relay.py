"""The relay's own copy of the allow-list must also keep a lead row to its drawn fields."""
import copy
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from egg.public_view import public_view

ROW = {
    'devices': {'supply': 't1', 'console': 't2', 'tv': 't3', 'controller': 't4',
                'powerLead1': 't5', 'powerLead2': 't6', 'controllerCable': 't7', 'videoCable': 't8'},
    'cables': {'lead1': ['supply.1', None], 'lead2': [None, 'tv.power'],
               'controller': ['pad.out', 'console.pad'], 'display': [None, None]},
    'hidden': ['t8'], 'sockets': {'tv': {'yaw': .62, 'half': [.15, .09, .07]}},
}


class ConsoleLeadRelay(unittest.TestCase):
    def relay(self, snap):
        body = public_view('A', json.dumps({'snap': snap}))
        return json.loads(body)['snap']

    def test_drawn_fields_pass_and_private_ones_are_dropped(self):
        dirty = copy.deepcopy(ROW)
        dirty.update(name='SECRET', contacts=[{'who': 'SECRET'}], game={'lit': ['SECRET']})
        dirty['devices']['owner'] = 'SECRET'
        dirty['cables']['audio'] = ['SECRET']
        dirty['sockets']['tv']['label'] = 'SECRET'
        dirty['hidden'].append('SECRET words')
        sent = {'time': 1, 'consoleLeads': [dirty], 'worldSim': {'consoleLinks': {'SECRET': {}}}}
        self.assertEqual(self.relay(sent), {'time': 1, 'consoleLeads': [ROW]})

    def test_the_empty_list_that_removes_the_last_rig_arrives(self):
        self.assertEqual(self.relay({'consoleLeads': []}), {'consoleLeads': []})


if __name__ == '__main__':
    unittest.main()
