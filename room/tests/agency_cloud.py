"""Offline policy tests. No renderer, HTTP, saved residents or real model calls."""
import json
from pathlib import Path
import sys
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import agency
import intelligence as ai
import semantic


def parsed(text):
    return semantic.requested(text,'Leo',{'kind':'other'})


def options(text,near=(),events=None,**kw):
    senses={'posture':'stand','movementSkill':{'nearby':list(near)},'skill':{'exchange':True},**kw}
    menu,axes=ai._menu(ai._actions('Leo',senses,{}))
    return agency.options(dict(mode='room',message=text,senses=senses),parsed(text),events or [],
                          {**menu,**ai._axes(axes)})[0]


for request,station,result in [('push the crate','crate','push'),('climb','steps','climb'),
                               ('grip the parallel bars','bars','grip_bars')]:
    assert options(request)==['approach '+station]
    assert options(request,[station])==[result]
    recovery=options(request,events=[{'type':'approach','target':station,'ok':False}])
    assert 'walk' in recovery and 'approach '+station not in recovery
    assert not any(v.startswith('pickup ') for v in recovery)
for word in ['salute','wave','point','jump']:
    assert options('Leo, please '+word)==[word]
assert options('Please stand up',posture='sit')==['change_posture stand']
assert options('Do not jump')==['stop']
assert options('What happens if you jump?')==['wait']
assert parsed('Pick up the apple and give it to Nia')['steps']==[
    {'type':'pickup','target':'apple'},{'type':'offer','target':'Nia','item':'apple'}]
assert parsed('Leo, push the crate then wave')['steps']==[{'type':'push'},{'type':'wave'}]
assert options('Give the apple to Nia',right={'grip':True,'holding':'apple'})==['offer Nia apple']
assert options('Give the apple to Nia')==['pickup apple']
assert options('Go to the steps',posture='lie')==['change_posture stand']
assert options('Turn right')==['turn_body right']
release=ai.action({'type':'open_hand','side':'right'}, {})
assert release['releaseIntent'] is True and release['fingers']==[0]*5
assert not ai.action({'type':'hand','side':'right','fingers':[0]*5},{}).get('releaseIntent')
assert options('Put the apple down',right={'grip':True,'holding':'apple'})==['open_hand right']
for request,axes in [('walk forward',[.6,0]),('walk backwards',[-.6,0]),('step left',[0,-.6]),
                     ('walk 1.5 metres right',[0,1.5]),('move forward 2 meters',[2,0])]:
    needed=parsed(request)['steps'][0]
    assert options(request)==['walk']
    schema=ai._schema(ai._actions('Leo',{},{}))
    frame={'current':{'left':{},'right':{}},'channel':'private','priority':{'needed':needed}}
    choice=dict(action='walk',goal='one step',reply='',see='floor')
    with patch.object(ai,'_completion',return_value=json.dumps(choice)) as model:
        move=json.loads(ai._infer('egg-awareness','',json.dumps(frame),None,False,schema=schema))
        assert move['values']==axes and model.call_count==1
assert 'push' not in options('push the crate',['crate'],left={'grip':True,'holding':'apple'})
free_senses={'posture':'stand','movementSkill':{'nearby':['crate']}}
menu,axes=ai._menu(ai._actions('Leo',free_senses,{}))
autonomous,priority=agency.options({'mode':'self','senses':free_senses,'reflection':{'alreadyNear':['blue']}},
                                   None,[],{**menu,**ai._axes(axes)})
assert 'approach crate' not in autonomous and 'approach blue' not in autonomous
assert 'change_posture stand' not in autonomous
assert {'wait','push','approach red','look','walk'}.issubset(autonomous) and priority is None
assert options('Go to the crate',['crate'])==['approach crate']
evidence={'mode':'room','message':'What are you holding?',
          'senses':{'right':{'holding':'pen','grip':False}}}
claim={'reply':'I am holding a pen','see':'I have the pen','action':{'type':'wait'}}
agency.ground(evidence,claim)
assert 'hands are empty' in claim['reply'] and 'pen' not in claim['see']
evidence['senses']['right']['grip']=True
agency.ground(evidence,claim)
assert 'pen in my right hand' in claim['reply']
assert ai.parallel.size(ai.parallel.fit_evidence({
    'current':{'left':{'grip':True,'holding':'ball','pads':['x'*8000]}},
    'personalExperience':{'intention':{'goal':'turn'},'trials':['a'*1000]}},'current',450))<=450


def infer(model,system,text,image,autonomous,*,schema):
    global frame,permitted
    frame=json.loads(text)
    permitted=schema['properties']['action']['enum']
    return json.dumps(answer)


state=dict(name='Leo',mode='room',agencyVersion=1,decisionVersion=1,message='wave',
           senses={'movementSkill':{'nearby':[]}},image=None)
with patch.object(ai,'_image',return_value=None),patch.object(ai,'_infer',infer), \
     patch.object(semantic,'interpret',return_value={'kind':'other'}), \
     patch.dict('os.environ',{'SIM_DECISIONS':'off','SIM_MODEL':'egg-awareness'}):
    answer=dict(action='salute',goal='',reply='Done',see='')
    rejected=ai.think(state)
    assert not rejected['action'] and not rejected['reply']
    answer['action']='wave'
    result=ai.think(state)
    assert result['action']=={'type':'wave'} and result['decision']['pursue']
    assert frame['priority']['needed']=={'type':'wave'} and permitted==['wave']
    state.update(mode='self',message='',objective=dict(slots=parsed('push the crate'),request='push the crate'))
    state['senses']['sensedOffer']={'from':'Nia','item':'apple'}
    answer['action']='approach crate'
    assert ai.think(state)['action']=={'type':'approach','target':'crate'}
    del state['objective'],state['senses']['sensedOffer']
    state.update(experience={},reflection={'intention':{'goal':'see the steps'},'rethink':'approach blue'})
    answer.update(action='approach steps',course='continue')
    assert ai.think(state)['course']=='continue'
    assert 'approach blue' not in permitted and 'wait' in permitted
    assert frame['personalExperience']==state['reflection']
    state['reflection']={'recentCircuit':['approach Player','approach Nia']}
    ai.think(state)
    assert 'approach Player' not in permitted and 'approach Nia' not in permitted
    state.update(mode='room',message='Come to me')
    ai.think(state)
    assert 'approach Player' in permitted
    menus={k:{'type':k} for k in ['wait','stop','look','jump']}
    allowed,advice=agency.options(dict(mode='self',attention=dict(active=True,cooperation='accept')),None,[],menus)
    assert 'Withdraw' in advice['effects']['stop'] and 'Continue' in advice['effects']['wait']
    assert set(allowed)=={'wait','stop','look'}
    senses={'sensedOffer':{'from':'Nia','item':'pen'},'left':{'grip':True,'holding':'apple'}}
    menus.update({k:dict(type=k,target='Nia',item='pen') for k in ('accept','decline')})
    menus.update(pickup=dict(type='pickup',target='pen'),touch=dict(type='reach_object',target='apple',side='right'))
    allowed,_=agency.options(dict(mode='peer',senses=senses),None,[],menus)
    assert set(allowed)=={'accept','decline','wait'}
    allowed,_=agency.options(dict(mode='self',senses=senses),None,[],menus)
    assert 'jump' in allowed and 'pickup' not in allowed and 'touch' not in allowed
    menus.update({label:dict(type='reach_object',side=side,target=target) for label,side,target in
                  [('same','right','rightHand'),('busy','left','board'),('free','right','board')]})
    allowed,_=agency.options(dict(mode='self',senses=senses),None,[],menus)
    assert 'free' in allowed and {'same','busy'}.isdisjoint(allowed)
    senses.pop('sensedOffer')
    senses['visible']={'pen':{'nearHand':'Nia'}}
    allowed,_=agency.options(dict(mode='self',senses=senses),None,[],menus)
    assert 'pickup' not in allowed
    senses['visible']['pen']={}
    allowed,_=agency.options(dict(mode='self',senses=senses),None,[],menus)
    assert 'pickup' in allowed
print('Player priority, changed tactics, ownership of goals and actuator validation passed.')
