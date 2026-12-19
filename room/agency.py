"""Restrict a decision to a current request or locally observed alternatives.

The model selects all motions, including repositioning after a miss. The room
alone decides whether an attempted operation had the requested effect.
"""
import re
import math
from semantic import STATIONS


def ground(state, result, *, generated=False):
    """Check spoken claims without turning silence or a question into consent."""
    senses=state['senses']
    hands={s:(senses.get(s) or {}) for s in ('left','right')}
    holding={s:h['holding'] for s,h in hands.items() if h.get('grip') and h.get('holding')}
    pocket=(senses.get('pocket') or {}).get('item')
    inventory=('I am holding '+', '.join(f'{item} in my {side} hand'+
               (' with shared support' if hands[side].get('shared') else '') for side,item in holding.items())+'.'
               if holding else 'My hands are empty.')
    inventory+=' '+(f'My pocket contains the {pocket}.' if pocket else 'My pocket is empty.')
    question=state.get('mode') in ('room','private','peer') and re.search(
        r"\b(?:what (?:are you (?:holding|carrying)|do you have(?=\s*(?:[?.!]|$|in your))|"
        r"is in your (?:left |right )?(?:hands?|pocket))|what's in your (?:left |right )?(?:hands?|pocket)|"
        r"are you (?:holding|carrying)|is your (?:left |right )?(?:hand|pocket) empty)\b",
        (state.get('message') or '').casefold().replace('’',"'"))
    pending=senses.get('sensedOffer')
    social=pending or senses.get('coordination') or (state.get('attention') or {}).get('cooperation')
    choice=(result.get('action') or {}).get('type')
    for field in ('reply','see'):
        text=result.get(field,'').strip().casefold().replace('’',"'")
        if not text:continue
        # Speech cannot perform or complete a transfer. A resident can stay
        # silent, discuss the invitation, decline it or change their mind.
        if social:
            completed=re.search(r"\b(?:i(?:'ve| have)? (?:received|handed|gave|got|took|passed) (?:it|the (?:item|object|apple|pen))|"
                                r"(?:handoff|exchange|transfer) (?:is |was )?(?:complete|done|successful))\b",text)
            yes=re.search(r"\b(?:i accept|i'll take it|yes,? please)\b",text)
            no=re.search(r"\b(?:i decline|no[,]? thanks|i don't want it)\b",text)
            if completed or (pending and (yes and choice!='accept' or no and choice!='decline')):
                result[field]=''
                continue
        # The cloud dialogue model receives the live grip state directly.
        # Preserve its words, including uncertainty. The physical transaction
        # and consent checks stay independent of any claim made in speech.
        if generated and field=='reply':continue
        claim=re.search(r"\b(?:i(?:'m| am| was)? (?:not )?(?:just )?(?:hold(?:ing)?|carry(?:ing)?|grip(?:ping)?|picked up|"
                        r"have nothing in (?:my )?(?:left |right )?(?:hands?|pocket)|"
                        r"empty-handed|"
                        r"have (?:an? |the )?(?:apple|pen|spray|ball|eraser))|my (?:left |right )?(?:hands?|pocket)"
                        r" (?:holds?|contains?|has|(?:is|are) (?:empty|full|holding|free))|"
                        r"(?:is|are|it's) in my (?:left |right )?(?:hands?|pocket)|hands? (?:are )?empty)\b",text)
        # Preserve a model's choice to withhold an answer or ask for clarity.
        short_answer=re.fullmatch(r"(?:(?:an?|the) )?(?:apple|pen|spray|ball|eraser|nothing|none|empty|yes|no)[.!]*",text)
        if field=='reply' and question and result.get('action') and (claim or short_answer):
            result[field]=inventory
        elif claim:
            result[field]=inventory if field=='see' or state.get('mode') in ('room','private') else ''


def _target(slots, events, index):
    steps=slots.get('steps') or []
    if steps:
        return steps[min(index,len(steps)-1)]
    visit,item,peer=(slots.get(k) for k in ('visit','item','recipient'))
    if visit and not any(e.get('ok') and e.get('type')=='approach' and e.get('target')==visit for e in events):
        return dict(type='approach',target=visit)
    if peer:
        return dict(type='offer',target=peer,item=item)
    if item:
        return dict(type='pickup',target=item)
    return {}


def _button_view(senses,events,commands,goal):
    """Find the button from a view of the casing. No hidden console pose."""
    display=senses.get('console') or {}
    casing=(senses.get('visible') or {}).get('console') or {}
    point=casing.get('point')
    if not point or not casing.get('eyes'):return None
    x,_,z=point
    radius=math.hypot(x,z)
    if not .25<radius<1.12:return None
    presses=[name for name,c in commands.items() if c['type']=='press_button']
    recent=[]
    for event in reversed(events):
        if event.get('type')!='press_button' or event.get('ok') is not False:break
        recent.append('press_button '+str(event.get('side')))
    if display.get('reachable'):
        fresh=[name for name in presses if name not in recent]
        if fresh:return fresh,goal
        if not presses:
            free=[name for name,c in commands.items() if c['type'] in ('store','open_hand')]
            if free:
                goal['status']='Free a hand for the button.'
                return free,goal
    def adjust(label,values,why):
        if label not in commands:return None
        goal.update(status=why,adjustment={'label':label,'values':[round(v,3) for v in values]})
        return [label],goal
    # A previous sidestep may have brought the screen into peripheral vision.
    # Recenter from the measured bearing instead of a full blind rotation.
    angle=math.atan2(x,z)
    if abs(angle)>.18:
        return adjust('turn_body '+('left' if angle>0 else 'right'),
                      [min(55,math.degrees(abs(angle)))],'Face the visible console.')
    if display.get('point'):
        bx,_,bz=display['point']
        nx,nz=bx-x,bz-z
        n=math.hypot(nx,nz)
        if n>.05:
            # The vector from the casing centre to the visible button estimates
            # the front normal. Step toward a central reach, leaving foot space.
            dx,dz=bx+.54*nx/n,bz+.54*nz/n
            distance=math.hypot(dx,dz)
            if distance>.035:
                k=min(.41/distance,1)
                return adjust('walk',[dz*k,-dx*k],'Align with the visible button and recheck reach.')
    # Without a readable display, sample a different side of the casing.
    # Reverse after a blocked step. The resulting pose must reveal the button
    # to the real vision sensor before press_button can enter the menu.
    fails=sum(e.get('type')=='walk' and e.get('ok') is False for e in events)
    arc=.62*(-1 if fails%2 else 1)
    ratio=.76/radius
    dx=x-ratio*(math.cos(arc)*x+math.sin(arc)*z)
    dz=z-ratio*(math.cos(arc)*z-math.sin(arc)*x)
    return adjust('walk',[dz,-dx],'Inspect another side of the console for the display.')


def options(state, slots, events, commands):
    """Return allowed schema labels and a compact instruction for every role."""
    personal=state.get('reflection') or {}
    mode=state['mode']
    player=mode in ('room','private')
    priority=(slots or {}).get('kind')
    active=(state.get('attention') or {}).get('active')
    if player and priority in ('cancel','negative'):
        return ['stop'],{'player':'Cancel current work. Hold the current grip.'}
    if priority!='task':
        if player and priority=='question':
            return ['wait'],{'player':'Respond to the current speaker while ongoing movement continues.',
                             'conversation':True}
        senses=state.get('senses') or {}
        offer=senses.get('sensedOffer') or {}
        invitation=None
        if offer and mode in ('peer','self'):
            # Give the listener one conversational turn. Deferring leaves
            # their current work intact and the next self turn open.
            replies=[key for key,c in commands.items() if c['type'] in ('accept','decline')
                     and c.get('target')==offer.get('from') and c.get('item')==offer.get('item')]
            if replies:
                effects={'wait':'Defer without answering. The offer can expire.'}
                for label in replies:
                    effects[label]=('Agree to start receiving. Both people coordinate until physical confirmation.'
                                    if commands[label]['type']=='accept' else
                                    'Refuse this offer. The giver keeps the object.')
                invitation={'invitation':f"{offer['from']} is offering the {offer['item']}.",
                            'effects':effects}
                if (senses.get('right') or {}).get('grip'):
                    invitation['constraint']='Your right hand is occupied. Only a free hand can accept later.'
                    for label,c in commands.items():
                        if c['type']=='store' and c.get('side')=='right':
                            effects[label]='Keep your current object in your pocket. The offer remains undecided.'
                            replies.append(label)
                if mode=='peer':return replies+['wait'],invitation
        # A refractory period applies only after unsuccessful or unchanged
        # attempts. It never assigns a new interest or prevents resting.
        if active:
            operation=(state.get('attention') or {}).get('cooperation')
            if operation in ('accept','offer') and mode in ('self','peer'):
                # A new sensory observation during an agreed exchange is
                # not a new invitation. They can still withdraw consent.
                return [key for key,c in commands.items() if c['type'] in ('wait','look','stop')],{
                    'commitment':'You agreed to receive an object.' if operation=='accept' else 'You offered an object.',
                    'effects':{'wait':'Continue the coordinated movement and check the result.',
                               'look':'Observe during the exchange.',
                               'stop':'Withdraw consent and cancel the handoff for both people.'}}
            if not offer:return list(commands),None
        held={hand.get('holding') for side in ('left','right')
              if (hand:=senses.get(side)) and hand.get('grip')}
        near=set((senses.get('movementSkill') or {}).get('nearby') or [])
        near.update(personal.get('alreadyNear',[]))
        def useful(label,c):
            if c['type'] in ('wait','stop'):return True
            if mode=='self' and c['type']=='reach_object':
                side=c.get('side','right')
                if c.get('target')==side+'Hand' or (senses.get(side) or {}).get('grip'):return False
            if c['type'] in ('pickup','reach_object','approach') and c.get('target'):
                if c['target'] in held or c['target']==offer.get('item'):return False
                sight=(senses.get('visible') or {}).get(c['target']) or {}
                if mode=='self' and c['type']!='approach' and sight.get('nearHand'):return False
            if c['type']=='reach_object' and personal.get('rethink')==f"reach {c['target']} {c['side']}":
                return False
            if label==personal.get('rethink'):return False
            if mode=='self' and label in personal.get('recentCircuit',[]):return False
            if c['type']=='approach' and c.get('target') in near:return False
            if c['type']=='change_posture' and c.get('posture')==senses.get('posture'):return False
            return True
        return [key for key,c in commands.items() if useful(key,c)],invitation
    prior=state.get('objective') or {}
    needed=_target(slots,events,0 if player else prior.get('step',0))
    goal={'player':(state.get('message') if player else prior.get('request',''))[:220],
          'needed':needed}
    if not player and prior.get('latest'):goal['correction']=prior['latest'][:130]
    if active and not player:
        goal['status']='Continue current movement until the body reports a result.'
        return ['wait'],goal
    senses=state['senses']
    kind=needed.get('type')
    target=needed.get('target')
    station=STATIONS.get(kind)
    movement=senses.get('movementSkill') or {}
    hands={side:senses.get(side) or {} for side in ('left','right')}
    held={side:hand.get('holding') for side,hand in hands.items() if hand.get('grip')}
    subjects={v for v in (target,station,needed.get('item'),slots.get('item')) if v}
    wished=[]
    last=events[-1] if events else {}
    missed=last.get('ok') is False
    if missed:goal['obstacle']=last.get('text','')[:90]
    if station and station in ('bars','steps','crate') and station not in (movement.get('nearby') or []):
        kind,target='approach',station
    if kind=='offer':
        item=needed.get('item')
        if item and held.get('right')!=item:
            kind,target='pickup',item
        elif last.get('code')=='unheard':
            kind='approach'
        else:
            subjects.difference_update(held.values())
    if kind in ('draw_circle','erase_ink'):
        tool='pen' if kind=='draw_circle' else 'eraser'
        if held.get('right')!=tool:kind,target='pickup',tool
        subjects.add(tool)
    if kind=='pickup' and target not in (senses.get('visible') or {}):
        clue=next((p for p in state.get('spatial',[]) if p.get('id')==target),None)
        if clue and clue.get('confidence',0)>=45 and clue.get('clue')!='checked empty':
            kind='approach'
            goal['checkMemory']=clue.get('where')
    # A hand beside an object is evidence of possible interference, not proof
    # of ownership. After a blocked attempt, reassess while that clue persists.
    hand=((senses.get('visible') or {}).get(target) or {}).get('nearHand')
    obstructed=kind=='pickup' and hand and any(
        e.get('type')=='pickup' and e.get('target')==target and e.get('ok') is False for e in events[-5:])
    if obstructed:
        goal['obstacle']=f'{target} is still near a hand ({hand}). Check for clearance before reaching again.'
    if kind in ('pickup','approach','offer','push','climb','jump','grip_bars','salute','wave','point','press_button',
                'draw_circle','erase_ink') and senses.get('posture','stand')!='stand':
        kind,target='posture',None
        needed={'type':kind,'posture':'stand'}
    if kind=='press_button':
        adjust=_button_view(senses,events,commands,goal)
        if adjust:return adjust
        if not (senses.get('console') or {}).get('reachable'):
            kind,target='approach','console'
    alternatives=[]
    for label,c in commands.items():
        k=c['type']
        if k in ('walk','turn_body','look') or (k=='focus_visible' and c.get('target') in subjects):
            alternatives.append(label)
        if k=='approach' and c.get('target') in subjects:alternatives.append(label)
        if k=='change_posture' and c.get('posture')=='stand' and senses.get('posture','stand')!='stand':
            alternatives.append(label)
        if k=='retrieve' and (senses.get('pocket') or {}).get('item') in subjects:alternatives.append(label)
        if k in ('store','open_hand') and kind in ('pickup','grip_bars','push','salute','wave','point'):
            if held.get(c['side']) not in subjects:alternatives.append(label)
        if kind=='posture':
            direct=k=='change_posture' and c['posture']==needed.get('posture')
        elif kind=='hand':
            direct=(k=='open_hand' and (not needed.get('item') or held.get(c['side'])==needed['item'])
                    and (not needed.get('side') or c['side']==needed['side']))
        elif kind=='turn':direct=k=='turn_body' and (not needed.get('direction') or c['direction']==needed['direction'])
        elif kind=='look':direct=(k=='focus_visible' and c.get('target')==target) if target else k=='look'
        else:
            direct=(k==kind and (not target or c.get('target')==target) and
                    (kind!='offer' or not needed.get('item') or c.get('item')==needed['item']))
        if direct and not (obstructed and k=='pickup'):wished.append(label)
    # The existing semantic classifier sometimes recognizes a request without
    # understanding its arguments. Leave the relevant motors to the model.
    if not needed:
        return list(commands),goal
    same=last.get('type')==kind and last.get('target')==target
    if not wished or same and (missed or kind=='approach' and station and station==target and last.get('ok')):
        goal['status']='Recover using local evidence. Change position, view or method.'
        if same:
            alternatives=[label for label in alternatives if label not in wished]
        for lesson in personal.get('recoveries',[]):
            if lesson.get('retry') in wished and lesson.get('method') in alternatives:
                goal['workedPreviously']=lesson['method']
                break
        return list(dict.fromkeys(alternatives+['wait'])),goal
    return wished,goal
