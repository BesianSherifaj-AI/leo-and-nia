"""No live calls. Check isolation, the single decision path and safe failure."""
import json
import threading
import unittest
from unittest.mock import patch
from agency_brain import sample,ai,decision
import gpu_budget as gpu
import parallel

def request(name='Nia'):
    frame=sample(name,'self')
    alias=gpu.RESIDENT_MODELS[name]
    frame.update(profile=dict(thinking=alias,vision=alias),
        roleMemory=dict(owner=name,private=False,turn=9,notes={r:['#8 fact-'+r+' | unconfirmed-'+r] for r in parallel.ROLES}))
    return frame

class Roles(unittest.TestCase):
    def setUp(self):
        mock=patch.object(ai,'available_models',return_value={i:True for i in gpu.RESIDENT_MODELS.values()})
        mock.start()
        self.addCleanup(mock.stop)
    def test_four_roles_one_action(self):
        frame=request()
        frame['senses']['right'].update(grip=True,holding='pen')
        barrier=threading.Barrier(4)
        seen={}
        def complete(payload,usage=None):
            key=payload['response_format']['json_schema']['name']
            self.assertEqual(payload['model'],'evolution-nia')
            parallel.check_budget(payload)
            text=payload['messages'][1]['content'][-1]['text']
            if usage is None:
                self.assertEqual(set(seen),set(parallel.ROLES))
                self.assertIn('right pen, pocket empty',text)
                self.assertIn('new detail',text)
                self.assertIn('continue experiment',text)
                self.assertIn('wait',text)
                return decision('relax')
            barrier.wait(timeout=3)
            seen[key]=text
            usage.update(prompt_tokens=400)
            self.assertIn('fact-'+key,text)
            for other in parallel.ROLES:
                if key!=other:self.assertNotIn('fact-'+other,text)
            if key!='movement':self.assertNotIn('unconfirmed-',text)
            self.assertEqual('image_url' in str(payload),key=='thinking')
            return json.dumps(dict(note={'self':'grip','movement':'wait','thinking':'new detail',
                                          'decision':'continue experiment'}[key]))
        with patch.object(ai,'_completion',side_effect=complete):
            result=ai.think(frame)
        self.assertEqual(result['action'],{'type':'relax'})
        self.assertEqual(result['consultation']['turn'],9)
    def test_owner_channel_and_reserve(self):
        for key,value in [('private',True),('owner','Leo'),('notes',{})]:
            frame=request()
            frame['roleMemory'][key]=value
            with patch.object(ai,'_completion',side_effect=AssertionError()),self.assertRaises(ValueError):
                ai.think(frame)
        with self.assertRaises(RuntimeError):
            parallel.check_budget(dict(max_tokens=128,messages=[dict(content='漢'*2300)]))
        frame=request('Nia')
        frame['profile']['vision']='evolution-leo'
        with self.assertRaises(RuntimeError):ai.think(frame)
    def test_incomplete_role_stops_the_turn(self):
        def broken(payload,usage=None):
            if usage is None:raise AssertionError('unexpected decision')
            raise RuntimeError('timeout')
        with patch.object(ai,'_completion',side_effect=broken),self.assertRaises(RuntimeError):
            ai.think(request())
    def test_launcher(self):
        device=type('Gpu',(),{'used':lambda s:10*gpu.MIB})()
        installed=[dict(identifier='egg-awareness',parallel=2)]
        def run(*args):
            if args[0]=='ps':return json.dumps(installed)
            self.assertEqual(args[0],'load')
            self.assertEqual(args[args.index('--parallel')+1],'4')
            installed.append(dict(identifier=args[args.index('--identifier')+1],parallel=4,
                                  modelKey=gpu.MODEL,vision=True,contextLength=32768))
        with patch.object(gpu,'_run',side_effect=run):
            gpu.prepare_residents(device)
            gpu.prepare_residents(device)
            self.assertEqual(len(installed),3)
            installed[1]['parallel']=1
            with self.assertRaises(RuntimeError):gpu.prepare_residents(device)

if __name__=='__main__':unittest.main()
