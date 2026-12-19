"""Deterministic local-observation fixture for button-seeking decisions."""
import json
import math
from pathlib import Path
import sys
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import agency
import intelligence as ai
import semantic


slots=semantic.requested('Nia, please press the button.','Nia',{'kind':'other'})
assert slots['steps']==[{'type':'press_button'}]


def choose(point,display,events):
    senses={'posture':'stand','visible':{'console':{'point':point,'eyes':'LR'}}}
    if display:senses['console']=display
    choices=ai._actions('Nia',senses,senses['visible'])
    menu,axes=ai._menu(choices)
    state={'mode':'self','senses':senses,'objective':{'slots':slots,'request':'press the button'}}
    labels,goal=agency.options(state,slots,events,{**menu,**ai._axes(axes)})
    assert 'approach console' not in labels
    frame={'current':{'left':{},'right':{}},'channel':'self','priority':goal}
    schema=ai._schema(choices)
    schema['properties']['action']=ai._enum(*labels)
    proposal=dict(action=labels[0],goal='reach the button',reply='',see='console')
    with patch.object(ai,'_completion',return_value=json.dumps(proposal)) as completion:
        raw=ai._infer('egg-awareness','',json.dumps(frame),None,True,schema=schema)
        move=ai._unpack(raw,senses['visible'],choices=choices,allowed=labels)
        assert completion.call_count==1
        assert move['action'],move
    return move['action']


def trial(initial):
    # Only the fixture knows the display orientation. The controller has the
    # casing location in its body frame until the front is actually readable.
    x,z=.76*math.cos(initial),.76*math.sin(initial)
    heading=math.atan2(-x,-z)
    events=[dict(type='approach',target='console',ok=True)]
    for _ in range(18):
        s,c=math.sin(heading),math.cos(heading)
        def local(dx,dz,y):
            return [round(c*dx-s*dz,2),y,round(s*dx+c*dz,2)]
        front=x>=.24 and abs(z)<=x*1.1
        pt=local(.171-x,-z,1.1)
        reachable=front and math.hypot(pt[0],pt[2])<.66 and pt[2]>.16
        display={'point':pt,'reachable':reachable} if front else None
        action=choose(local(-x,-z,1.44),display,events)
        if action['type']=='press_button':
            assert reachable
            events.append(dict(action,ok=False))
            retry=choose(local(-x,-z,1.44),display,events)
            assert retry['type']=='press_button' and retry['side']!=action['side']
            return len(events)-2
        if action['type']=='turn':
            assert 0<abs(action['yaw'])<=55
            heading-=math.radians(action['yaw'])
        else:
            assert action['type']=='walk'
            f,r=action['forward'],action['right']
            assert .03<math.hypot(f,r)<.5
            x+=s*f-c*r
            z+=c*f+s*r
        events.append(dict(action,ok=True))
    raise AssertionError(events)


print('Steps to obtain a reachable press from eight initial views',
      [trial(i*math.pi/4) for i in range(8)])
