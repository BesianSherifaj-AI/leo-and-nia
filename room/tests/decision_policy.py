"""Isolated CPU regressions for action evidence and correction carryover."""
from pathlib import Path
import sys,unittest,os
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import decision as d
import semantic
import intelligence as ai

class Decision(unittest.TestCase):
    def test_repair(self):
        for name,peer in [('Leo','Nia'),('Nia','Leo')]:
            original=f'{name}, go to {peer} first, grab the apple and give it to {peer}'
            later=original+' please'
            initial=semantic.interpret(original,name)
            after=semantic.interpret(f'{name}, no, I meant me first',name,original)
            self.assertEqual((after['visit'],after['item'],after['recipient']),('You','apple',peer))
            repair=dict(utterance=original,before=initial,after=after)
            state=dict(name=name,mode='room',message=later,senses={})
            state['repairs']=[repair]
            self.assertEqual(d.perceive(state)[0]['visit'],peer)
            state['repairs']=[repair,dict(repair,utterance=original+'.')]
            self.assertEqual(d.perceive(state)[0]['visit'],'You')
            self.assertEqual(d.perceive(dict(state,message='What are you holding?'))[0]['visit'],None)
    def test_offer(self):
        for held,grip,shared in [('eraser',True,None),('pen',True,None),('pen',True,'Nia'),('pen',False,None),
                                 ('apple',False,None),('apple',True,'Nia'),('apple',True,None)]:
            s=dict(skill=dict(exchange=True),right=dict(grip=grip,holding=held,shared=shared))
            menu=ai._menu(ai._actions('Leo',s,{}))[0].values()
            offered=[a['item'] for a in menu if a['type']=='offer']
            self.assertEqual(offered,[held] if held in ('apple','pen') and grip and not shared else [])
        for item in ['apple','pen']:
            s=dict(skill=dict(exchange=True),sensedOffer={'from':'Leo','item':item})
            menu=ai._menu(ai._actions('Nia',s,{}))[0].values()
            self.assertEqual({a['type'] for a in menu if a.get('item')==item},{'accept','decline'})
            for kind in ('offer','accept','decline'):
                command=dict(type=kind,target='Leo',item=item)
                self.assertEqual(ai.action(command,{}),command)
        for response in ['decline','wait','accept',None]:
            act=dict(type=response) if response else None
            result=d.choose(dict(name='Nia'),dict(action=act),dict(sensedOffer={'from':'Leo'}),[],dict(kind='other'),[])
            self.assertEqual(result['action'],act)
    def test_release_setting(self):
        for side in ['left','right']:
            for shared in [None,'Nia']:
                s={side:dict(holding='spray',grip=True,shared=shared)}
                m=ai._menu(ai._actions('Leo',s,{}))[0]
                self.assertEqual([k for k in m if k.startswith('open_hand')],[] if shared else ['open_hand '+side])
                if not shared:
                    self.assertEqual(ai.action(m['open_hand '+side],{}),
                                     dict(type='hand',side=side,fingers=[0.]*5,releaseIntent=True))
        with self.assertRaises(ValueError):
            ai.action({'type':'open_hand','side':'invalid'}, {})
    def test_earshot(self):
        for name,peer in [('Leo','Nia'),('Nia','Leo')]:
            s=dict(kind='task',visit='You',item='apple',recipient=peer,confidence=.98)
            b=dict(right=dict(holding='apple',grip=True))
            choices=[dict(type='approach',target=t) for t in (peer,'You','red')]
            choices.append(dict(type='offer',target=peer,item='apple'))
            e=[dict(type='approach',target='You',ok=True)]
            def best():return d.rank(name,s,b,e,choices)[0][1]
            self.assertEqual(best(),choices[-1])
            self.assertFalse(d.last_contact([dict(**choices[-1],ok=False,code='declined')],peer))
            e.append(dict(**choices[-1],ok=False,code='unheard'))
            self.assertEqual(best(),choices[0])
            e.append(dict(**choices[0],ok=True))
            self.assertEqual(best(),choices[-1])
    def test_penalty(self):
        for name in ['Leo','Nia']:
            slots=semantic.interpret('Pick up the apple',name)
            act=dict(type='pickup',target='apple')
            sense=dict(right={},visible={})
            tests=[[dict(**act,ok=False)]*n for n in range(4)]
            vals=[next(v for v,a in d.rank(name,slots,sense,e,[act]) if a==act) for e in tests]
            self.assertGreater(vals[0],vals[-1])
            self.assertEqual(d.rank(name,slots,sense,tests[-1],[act])[0][1]['type'],'defer')

if __name__=='__main__':unittest.main()
