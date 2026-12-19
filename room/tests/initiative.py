"""Offline motor autonomy checks with real menus and competing rankings."""
import json
import unittest
from unittest.mock import patch
from agency_brain import ai, sample
import decision


class Initiative(unittest.TestCase):
    def test_no_override(self):
        for name in ai.RESIDENTS:
            state=sample(name,'room')
            state.update(message='Pick up the pen',decisionVersion=1)
            with patch.object(decision,'rank',return_value=[(1,dict(type='pickup',target='pen'))]):
                for action in ('wait','relax','kick left','pickup apple','not an action'):
                    raw=json.dumps(dict(pursue=False,goal='My own interest',action=action,reply='No thanks.'))
                    with patch.object(ai,'_infer',return_value=raw) as infer:
                        result=ai.think(state)
                    self.assertIn('pursue',infer.call_args.kwargs['schema']['properties'])
                    self.assertFalse(result['decision']['pursue'])
                    self.assertEqual(result['goal'],'My own interest')
                    if action=='not an action':
                        self.assertIsNone(result['action'])
                        self.assertIn('rejected',result)
                    else:
                        self.assertEqual(result['action']['type'],action.split()[0])
                        self.assertNotEqual(result['action'].get('target'),'pen')
                        self.assertEqual(result['reply'],'No thanks.')

    def test_revocable_request_with_axes(self):
        state=sample('Nia','room')
        state.update(message='Get the apple',decisionVersion=1)
        for pursue in [True,False]:
            raw=json.dumps(dict(pursue=pursue,action='walk',goal='Explore',reply='',see='floor'))
            with patch.object(ai,'_completion',side_effect=[raw,'{"values":[1,0]}']):
                result=ai.think(state)
            self.assertEqual(result['decision']['pursue'],pursue)
            self.assertEqual(result['action'],dict(type='walk',forward=1,right=0))
            self.assertEqual(result['goal'],'Explore')

    def test_offer_leaves_room_for_other_choices(self):
        state=sample('Leo','peer')
        state.update(decisionVersion=1,message='I am waiting for you.',speaker='Nia')
        state['senses']['sensedOffer']=dict(item='apple',**{'from':'Nia'})
        for label in ('accept Nia apple','decline Nia apple','wait','change_posture sit','focus_visible board'):
            with patch.object(ai,'_infer',return_value=json.dumps(dict(action=label))) as infer:
                result=ai.think(state)
            self.assertIsNotNone(result['action'])
            self.assertNotIn('pursue',infer.call_args.kwargs['schema']['properties'])
            self.assertEqual(result['action']['type']=='accept',label.startswith('accept'))

    def test_physical_requirements_and_options(self):
        for posture in ai.POSTURES:
            s=sample()['senses']
            s['posture']=posture
            menu,axes=ai._menu(ai._actions('Leo',s,s['visible']))
            for label in ('approach board','pickup apple'):
                self.assertEqual(label in menu,posture=='stand')
            self.assertIn('change_posture stand',menu)
            self.assertIn('wait',menu)
            self.assertIn('turn_body right',ai._axes(axes))


if __name__=='__main__':
    unittest.main()
