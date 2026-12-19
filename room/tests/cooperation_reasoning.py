"""Model-boundary checks only. No room, network, GPU or persistent memory."""
import json
from pathlib import Path
import sys
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import agency
import intelligence as ai
import parallel
import semantic
import cloud_replica

with patch.object(cloud_replica.sys,'platform','linux'):
    for replica in range(6):
        with patch.dict('os.environ',{'SIM_CLOUD_REPLICA':str(replica),'SIM_CLOUD_SPEECH':'1'}):
            assert [cloud_replica.model_port(i,speech=True) for i in (0,1)]==[19230,19231]
            assert cloud_replica.model_port(0)==19130+2*(replica%3)
            assert cloud_replica.gateway_port()==(19200+replica if replica else 1234)
        with patch.dict('os.environ',{'SIM_CLOUD_REPLICA':str(replica),'SIM_CLOUD_SPEECH':'0'}):
            assert cloud_replica.model_port(0)==19130+2*replica


def decide(mode,selected,reply='',**params):
    """Capture what each role and the final decoder actually receive."""
    senses=dict(posture='stand',skill={'exchange':True},left={},right={},visible={})
    senses.update(params.pop('senses',{}))
    frame=dict(name='Nia',mode=mode,agencyVersion=1,decisionVersion=1,image=None,
               message='Would you like it?',speaker='Leo (ahead)',senses=senses,
               memory=['4s ago Nia: Which one?', '2s ago Leo: The one I picked up.'],
               roleMemory=dict(owner='Nia',private=mode=='private',turn=2,notes={k:[] for k in parallel.ROLES}))
    frame.update(params)
    trace={}
    def respond(payload,usage=None):
        parallel.check_budget(payload)
        spec=payload['response_format']['json_schema']
        key=spec['name']
        if key=='focus':key='self'
        if key=='dialogue':key='self' if 'enum' in spec['schema']['properties']['note'] else 'decision'
        if key=='evidence':key='decision'
        text=payload['messages'][1]['content'][-1]['text']
        if usage is not None and 'action' in spec['schema']['properties']:
            trace['movement']=(payload['messages'][0]['content'],text)
            trace['choices']=spec['schema']['properties']['action']['enum']
            return json.dumps(dict(action=selected,goal='my choice'))
        trace[key if usage is not None else 'final']=(payload['messages'][0]['content'],text)
        if usage is not None:
            if spec['name']=='dialogue':
                if key=='self':
                    data=dict(note=params.get('testFocus','conversation'),reply=reply,address='Player',situation='temporary')
                    return json.dumps({k:v for k,v in data.items() if k in spec['schema']['properties']})
                return json.dumps(dict(note='own preference',reply=reply))
            # The movement adviser and the decider may freely disagree.
            note=dict(self='conversation',thinking='the floor',decision='consider my current work',
                      movement='wait')[key]
            if key=='movement' and note not in spec['schema']['properties']['note']['enum']:
                note=spec['schema']['properties']['note']['enum'][0]
            return json.dumps(dict(note=note,**({'facts':'reported evidence'} if 'facts' in spec['schema']['properties'] else {})))
        trace['choices']=spec['schema']['properties']['action']['enum']
        data=dict(action=selected,goal='check my choice',see='',reply=reply)
        if 'course' in spec['schema']['properties']:data['course']='rest'
        return json.dumps({k:v for k,v in data.items() if k in spec['schema']['properties']})
    with patch.object(ai,'_image',return_value=None),patch.object(ai,'_completion',side_effect=respond), \
         patch.object(semantic,'interpret',return_value={'kind':'other'}), \
         patch.dict('os.environ',{'SIM_DECISIONS':'off','SIM_MODEL':ai.RESIDENT_MODELS['Nia']}):
        answer=ai.think(frame)
    assert set(trace)==set(parallel.ROLES)|({'final','choices'} if 'final' in trace else
                                           {'choices'} if answer.get('dialogue') or answer.get('rejected') else set())
    return answer,trace


for item in ('pen','apple'):
    offer={'from':'Leo','item':item,'id':'ask-3','secondsLeft':8}
    pending=dict(sensedOffer=offer)
    accept='accept Leo '+item
    decline='decline Leo '+item
    for label,reply in ((accept,'Yes, please.'),(decline,'No thanks, I have other plans.'),('wait','')):
        answer,trace=decide('peer',label,reply,senses=pending)
        assert answer['action']['type']==label.split()[0] and answer['reply']==reply
        assert set(trace['choices'])=={accept,decline,'wait'}
        for role in (*parallel.ROLES,'final'):
            prompt,text=trace[role]
            assert 'ask-3' in text and '"secondsLeft":8' in text
            assert 'Prioritize the player' not in text
            if role in ('self','decision','final'):assert 'Which one?' in text
        assert 'No assigned goal' not in trace['final'][0]
    # A deferral neither settles the offer nor removes unrelated activity.
    answer,trace=decide('self',decline,'No thanks.',senses=pending)
    assert answer['action']['type']=='decline' and answer['reply']=='No thanks.'
    assert {accept,decline,'wait','walk'}.issubset(trace['choices'])
    assert 'invitation' in trace['final'][1]
    answer,trace=decide('self','wait','I accept.',senses=pending)
    assert answer['action']['type']=='wait' and not answer['reply']
    answer,trace=decide('peer',accept,'I received it.',senses=pending)
    assert answer['action']['type']=='accept' and not answer['reply']
    occupied=dict(pending,right=dict(grip=True,holding='pen' if item=='apple' else 'apple'))
    answer,trace=decide('peer','wait',senses=occupied)
    assert set(trace['choices'])=={decline,'wait'}
    occupied['pocket']=dict(right=dict(ready=True))
    answer,trace=decide('peer','store right',senses=occupied)
    assert answer['action']==dict(type='store',side='right')
    assert set(trace['choices'])=={decline,'wait','store right'}
    answer,trace=decide('self',accept)
    assert not answer['action'] and accept not in trace['choices']
    # A genuine player request keeps the existing priority.
    answer,trace=decide('room','wave',message='Wave',speaker='Player',
                        senses=dict(pending,movementSkill={'nearby':[]}))
    assert trace['choices']==['wave'] and answer['action']=={'type':'wave'}
    assert 'Prioritize the player' in trace['final'][1]

coord=dict(role='receiver',partner='Leo',item='pen',phase='accepted',progress='matching hands',
           seconds=8,shared=True)
attention=dict(active=True,cooperation='accept',changes=['a sound'])
for label,choice in [('wait','continue_exchange'),('stop','withdraw_consent')]:
    answer,trace=decide('self',choice,attention=attention,senses=dict(coordination=coord))
    assert answer['action']=={'type':label}
    assert set(trace['choices'])=={'continue_exchange','withdraw_consent','look'}
    for key in (*parallel.ROLES,'final'):
        assert 'matching hands' in trace[key][1] and '"shared":true' in trace[key][1]
    assert 'withdrawal' in trace['final'][1] and 'Prioritize the player' not in trace['final'][1]

for label in ('wait','stop','relax'):
    answer,trace=decide('self',label,experience=dict(choices={'at rest':5},similarViewSeconds=18))
    assert answer['action']=={'type':label}
    assert 'purposeful rest' in trace['decision'][0] and 'purposeful rest' in trace['final'][1]
    assert {'look','walk','wait','stop'}.issubset(trace['choices'])

question=dict(mode='room',message='What are you holding?',senses={'right':{'grip':True,'holding':'pen','shared':True}})
answer=dict(action={'type':'wait'},reply='',see='')
agency.ground(question,answer)
assert answer['reply']==''
answer['reply']='I would rather not say.'
agency.ground(question,answer)
assert answer['reply']=='I would rather not say.'
answer['reply']='I have the apple.'
agency.ground(question,answer)
assert 'shared support' in answer['reply'] and 'apple' not in answer['reply']
for claim in ('I have nothing in my hands.', "No, I'm just holding an apple.", "I am empty-handed."):
    answer['reply']=claim
    agency.ground(question,answer)
    assert 'shared support' in answer['reply'] and 'apple' not in answer['reply']
answer['reply']='Could you give me a moment to move my hand?'
agency.ground(dict(question,message='Ready?'),answer)
assert answer['reply'].endswith('my hand?')

item=dict(point=[0,1,.4],eyes='LR',nearHand='Leo')
senses=dict(visible={'pen':item},posture='stand',skill={'exchange':True})
visible=ai._sight(senses)
assert visible['pen']['nearHand']=='Leo'
compressed=json.loads(parallel.fit_evidence(dict(attention=attention,current=dict(
    visible=visible,coordination=coord,right={'pads':['x'*10000]})),'current',450))
assert compressed['attention']['cooperation']=='accept'
assert compressed['current']['coordination']==coord
assert compressed['current']['visible']['pen']['nearHand']=='Leo'
choices=ai._actions('Nia',senses,visible)
menu,axes=ai._menu(choices)
events=[dict(type='pickup',target='pen',ok=False),dict(type='approach',target='pen',ok=True)]
def possible():
    return agency.options(dict(mode='self',senses=senses),dict(kind='task',steps=[dict(type='pickup',target='pen')]),
                          events,{**menu,**ai._axes(axes)})
labels,reason=possible()
assert 'pickup pen' not in labels and 'hand' in reason['obstacle']
item.pop('nearHand')
assert possible()[0]==['pickup pen']
print('Passed invitation, deferral, choice, withdrawal, pressure, speech and evidence checks.')

context=dict(mode='room',name='Nia',agencyVersion=1,message='Which message was the latest?',
             speaker='Player',memory=['2s ago Leo: I heard it.'],thread=['☺'*240]*4,
             attention={'changes':['feedback '*40]*3},reflection={'notes':'x'*6600})
trimmed=json.loads(ai._context(context,dict(posture='stand',visible={},left={},right={}),{},None))
assert trimmed['newSpeech']==context['message'] and trimmed['thread']==context['thread']
assert 'personalExperience' not in trimmed
for cap in (320,1200,5000):
    text=parallel.conversation(trimmed,cap)
    assert parallel.size(text)<=cap and context['message'] in text
invalid=ai._unpack(json.dumps(dict(action='wait',reply='hi',address='stranger',see='',goal='')),
                   {},None,choices=choices,allowed=['wait'],listeners=('Player','Leo'))
assert not invalid['action'] and not invalid['reply'] and invalid['rejected']=='Unknown listener'

# A conversation can carry an updated account without turning it into a
# perception, a goal, a message or a command. Unknown fields still fail.
frame=dict(channel='private',current={'left':{},'right':{}},focus='conversation',
           priority={'conversation':True},thread=['It was outside.'],newSpeech='And now?',
           suggestions={'decision':'outdated guess'})
assert parallel.update_scene(frame)
assert 'My last answer' in parallel.conversation(dict(frame,lastSpoken='My last answer'),1000)
assert 'My last answer' not in parallel.conversation(dict(frame,channel='room',lastSpoken='My last answer'),1000)
assert 'outdated guess' not in parallel.conversation(frame,1000)
turn=dict(heard='Your pick?',said='Tangerine')
assert 'Tangerine' in parallel.conversation(dict(frame,recalledTurn=turn),1000)
social=parallel.conversation(dict(frame,focus='social',recalledTurn=turn),1000)
assert social.index('It was outside.')<social.index('Tangerine')<social.index('Latest message')
assert 'Tangerine' not in parallel.conversation(dict(frame,recalledTurn=turn,focus='senses'),1000)
assert 'Tangerine' not in parallel.conversation(dict(frame,recalledTurn=turn),50)
schema=ai._obj(action=ai._enum('wait'),see={'type':'string'},goal={'type':'string'},reply={'type':'string'})
def predict(extra):
    def completion(payload):
        parallel.check_budget(payload)
        assert list(payload['response_format']['json_schema']['schema']['properties'])==['situation','reply','action']
        return json.dumps(dict(situation='A claim',reply='I am unsure.',action='wait',**extra))
    with patch.object(ai,'_completion',side_effect=completion):
        return json.loads(ai._infer(ai.RESIDENT_MODELS['Nia'],'',json.dumps(frame),None,False,schema=schema))
assert predict({})=={'action':'wait','reply':'I am unsure.'}
try:
    predict({'see':'A claim'})
except ValueError:
    pass
else:
    raise AssertionError('Unexpected output field accepted')
assert not parallel.update_scene(dict(frame,thread=[]))
assert not parallel.update_scene(dict(frame,focus='senses'))
assert not parallel.update_scene(dict(frame,priority={'invitation':'A new offer'}))
answer,trace=decide('peer','wait','',message='What did you hear?')
assert 'Message: "What did you hear?"' in trace['self'][1]
assert 'Choose its evidence category.' in trace['self'][1]
assert answer['action']['type']=='wait' and not answer['reply']

with patch.object(cloud_replica.sys,'platform','linux'),patch.dict('os.environ',{
        'SIM_CLOUD_REPLICA':'5','SIM_CLOUD_SPEECH':'1','SIM_CLOUD_DUET':'1'}):
    assert cloud_replica.model_port(1)==19135 and cloud_replica.model_port(0,speech=True)==19230
    # A second motor request keeps real contact and coordinates, never a
    # conversation or a replacement for the posture chosen by the model.
    pose=dict(left={},right={},touch=[['palm','wood',.1]],visible={'pen':{'point':[.1,1,.5]}},
              console='distractor',smell='distractor')
    movement=dict(current=pose,channel='self',available=['hands'],bodyOnly=True)
    def choose_pose(payload,usage=None):
        parallel.check_budget(payload)
        label=payload['response_format']['json_schema']['name']
        if label=='decision':return json.dumps(dict(goal='both palms',action='hands'))
        assert label=='coordinates'
        text=payload['messages'][1]['content'][-1]['text']
        assert 'distractor' not in text and 'wood' in text and '"pen":[0.1,1,0.5]' in text
        return json.dumps(dict(values=[.25]*22))
    with patch.object(ai,'_completion',side_effect=choose_pose):
        moved=json.loads(ai._infer(ai.RESIDENT_MODELS['Nia'],'',json.dumps(movement),None,True,
                                   schema=ai._obj(goal={'type':'string'},action=ai._enum('hands'))))
    assert moved==dict(action='hands',goal='both palms',values=[.25]*22)
    answer,trace=decide('room','wait','In the garden.',thread=['They ran outside.'],message='Where?',speaker='Player')
    assert answer['reply']=='In the garden.' and answer['address']=='Player' and 'final' not in trace
    assert 'answer' not in answer['consultation']['roles']['self'] and 'temporary' not in json.dumps(answer)
    quotes=[['Leo','We were outside.'],['Nia','At dusk.'],['Leo','Time to head back.']]
    answer,trace=decide('room','wait','At dusk.',speaker='Player',message='What did you say?',dialogue=quotes)
    assert json.dumps(quotes,separators=(',',':')) in trace['self'][1] and not answer.get('dialogue')
    answer,trace=decide('private','wait','No.',speaker='Player',message='Did I say anything?',dialogue=quotes)
    assert 'We were outside.' not in trace['self'][1]
    answer,trace=decide('room','wait','Here.',testFocus='senses',message='Where are you?',speaker='Player')
    assert 'final' in trace and 'Current body' in trace['final'][1]
    answer,trace=decide('private','wait','My answer.',message='What did I ask in private?',speaker='Player')
    assert 'address' not in answer and not answer.get('dialogue') and 'final' not in trace
    assert answer['reply']=='My answer.' and 'What did I ask in private?' in trace['self'][1]
    answer,trace=decide('private','wait','I have the pen.',message='What are you holding?',speaker='Player',
                        senses=question['senses'])
    assert 'right pen (shared)' in trace['self'][1] and answer['reply']=='I have the pen.'
    assert 'note' not in answer and 'answer' not in answer['consultation']['roles']['self']
    answer,trace=decide('private','wait','conversation',message='What is this called?',speaker='Player')
    assert 'final' in trace and 'Current body' in trace['final'][1]
    blocked=dict(action={'type':'wait'},reply='I accept.',see='')
    agency.ground(dict(question,senses=pending),blocked,generated=True)
    assert not blocked['reply']
    answer,trace=decide('self','wait','My thought.',dialogue=[None,['Someone','not valid'],['Nia','My first words.']])
    assert answer['reply']=='My thought.' and 'My first words.' in trace['decision'][1]
    assert 'not valid' not in trace['decision'][1]
    answer,trace=decide('self','wait','Unspoken.',dialogue=[],listening=True)
    assert not answer['reply']
    answer,trace=decide('peer','wait','<invalid>',dialogue=[])
    assert not answer['reply']
    for text in ('','I liked the view.'):
        answer,trace=decide('peer','wait',text,dialogue=[['Nia','At the top.'],['Leo','From here?']])
        assert answer['dialogue'] and answer['reply']==text and answer['action']['type']=='wait'
        assert 'From here?' in trace['decision'][1] and 'From here?' not in trace['movement'][1]
        assert 'motor' not in answer['consultation']['roles']['movement'] and 'final' not in trace
        assert 'draft' not in answer['consultation']['roles']['decision']
    answer,trace=decide('peer','bad action','A draft.',dialogue=[])
    assert not answer['reply'] and not answer['action']
    answer,trace=decide('peer','wait',dialogue=[],senses=pending)
    assert 'dialogue' not in answer and 'decline Leo apple' in trace['choices']
    private={'channel':'self','current':{},'private':True}
    parallel.prepare_dialogue({'dialogue':[['Player','Secret']]},private)
    assert 'dialogue' not in private
