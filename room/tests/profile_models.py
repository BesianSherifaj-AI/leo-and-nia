"""Contract tests with controlled aliases and no network access."""
import json
import unittest
from unittest.mock import patch
from agency_brain import sample,ai,decision

class ModelSettings(unittest.TestCase):
    def test_dense_frame_preserves_new_speech_and_touch(self):
        frame=sample('Leo','room')
        frame.update(memory=['old'*70]*10,spatial=[{'id':'marker','clue':'near '*40}]*4)
        frame['senses']['contacts']=[dict(part='thumb',material='metal',pressure=.9,
            location=[.2,1,.4],motion='sliding',speed=.34)]
        with patch.object(ai,'_completion',side_effect=[decision('wait')]) as send:
            ai.think(frame)
        text=send.call_args.args[0]['messages'][1]['content'][-1]['text']
        self.assertIn('sliding',text)
        self.assertIn(frame['message'],text)
        self.assertLess(len(text),3000)
        self.assertEqual(len(frame['memory']),10)

    def test_separate_roles(self):
        args=sample('Nia','self')
        args.update(profile={'vision':'vision-test','thinking':'mind-test','guidance':'This advice is optional','variation':.35},
            experience={'secondsSampled':1})
        with patch.object(ai,'available_models',return_value={'mind-test':False,'vision-test':True}), \
             patch.object(ai,'_completion',side_effect=['a blue mark',decision('wait')]) as send:
            result=ai.think(args)
        vision,mind=(call.args[0] for call in send.call_args_list)
        self.assertEqual((vision['model'],mind['model']),('vision-test','mind-test'))
        self.assertEqual(mind['temperature'],.35)
        self.assertNotIn('advice',str(vision))
        self.assertNotIn('image_url',str(mind))
        self.assertIn('a blue mark',str(mind))
        self.assertIn('This advice is optional',str(mind))
        self.assertEqual(result['action'],{'type':'wait'})
        self.assertEqual(result['models']['thinking'],'mind-test')
        args['profile']['vision']='mind-test'
        with patch.object(ai,'available_models',return_value={'mind-test':False}),self.assertRaises(RuntimeError):
            ai.think(args)
    def test_joints_and_switch(self):
        frame=sample()
        def choose(label,*axes):
            raw=dict(json.loads(decision(label)),values=axes)
            with patch.object(ai,'_infer',return_value=json.dumps(raw)):
                return ai.think(frame)['action']
        self.assertEqual(choose('joint knee right',42),dict(type='joint',joint='knee',side='right',degrees=42))
        self.assertEqual(choose('joint spine',-4),dict(type='joint',joint='spine',degrees=-4))
        self.assertIsNone(choose('joint knee left',85))
        self.assertIsNone(choose('press_button right'))
        frame['senses'].update(console={'reachable':True})
        frame['senses']['visible']['console']={'point':[0,1.4,.7],'eyes':'LR'}
        self.assertEqual(choose('press_button right'),{'type':'press_button','side':'right'})
        frame['senses']['right']['holding']='pen'
        self.assertIsNone(choose('press_button right'))

if __name__=='__main__':unittest.main()
