"""Acceptance via an isolated room's ordinary viewer protocol.

python -B tests/solo_suite.py --list
python -B tests/solo_suite.py --port 18743 --skill approach --count 1 --output ../solo.jsonl
python -B tests/solo_suite.py --summary --output ../solo.jsonl

Use the coordinator's guarded server. Every run fixes all ten opportunities
up front. The append-only report resumes unstarted cases, retains interruptions
as failures and never enables a second resident. Use a new report after changes.
"""
import argparse
import sys
import asyncio
import hashlib
import json
import math
import re
import statistics
import time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

OBJECTS = ('apple', 'pen', 'eraser', 'spray', 'ball')
NAMES = dict(apple='apple', pen='pen', eraser='eraser', spray='spray can', ball='ball')
FRAMES = ('Leo, {}.', 'Could you {}, Leo?', 'Leo, please {}.', 'Leo, can you {}?',
          'Would you mind helping me, Leo? Please {}.', 'Leo, would you {}?',
          'Leo, I would like you to {}.', 'Please {}, Leo.', 'Leo, could you {} now?',
          'Leo, when you are ready, {}.')
TARGETS = {'red': (3.32, 2.32), 'blue': (-3.32, 2.32), 'yellow': (.25, -3.85), 'board': (6.27, 0)}
LABELS = {'red': 'red sphere', 'blue': 'blue triangle', 'yellow': 'yellow cube', 'board': 'whiteboard'}
POSES = {'sit': (.05, -1.55, .01), 'lie': (-math.pi/2, -math.pi/2, 0),
         'stand': (0, 0, 0), 'bend': (1.04, -.52, .87), 'crouch': (.55, -1.32, 2.48)}
SKILLS = ['approach', 'walk', 'turn', 'look', 'hand', 'fingers', 'vision',
          'hearing', 'far-room', 'direct-far', 'impact', 'silent', 'kick',
          'correction', 'blocked', 'recovery', 'draw', 'erase', 'wall', 'spray', *POSES]
SKILLS += ['approach-'+k for k in TARGETS]
SKILLS += [op+'-'+k for k in OBJECTS for op in ('pickup', 'pickup-floor', 'carry', 'store', 'retrieve', 'drop')]
SKILLS += ['dual-hands','eye-cover','giver-ready','receiver-ready']


def trial(skill, i):
    steps = []
    side = ('right', 'left')[i % 2]
    def ask(kind, target, phrases, timeout=13, channel=None):
        wording = phrases.split('|')
        j = (i + 3*len(steps)) % 10
        text = FRAMES[j].format(wording[j % len(wording)]) if phrases else ''
        steps.append(dict(kind=kind, target=target, text=text, seconds=timeout,
                          to=('Leo' if i % 2 == 0 else '') if channel is None else channel))
    fixture = 'open'
    if skill.startswith('approach'):
        k = skill.partition('-')[2] or 'You'
        fixture = 'approach' if k == 'You' else ('board' if k == 'board' else 'view-'+k)
        t = 'me' if k == 'You' else 'the '+LABELS[k]
        ask('approach', k, f'come close to {t}|walk over to {t}|stand near {t}|move closer to {t} and stop nearby|walk up to {t}', 33)
    elif skill in ('hearing', 'far-room', 'direct-far'):
        fixture = 'hear-near' if skill == 'hearing' else 'hear-far'
        ask(skill, '', 'tell me if you hear me|say hello if you can hear me|let me know if you heard my voice|can you hear this message|say hi if you heard that', 12,
            'Leo' if skill == 'direct-far' else '')
    elif skill in ('impact', 'silent'):
        fixture = skill
        ask(skill, '', '', 12)
    elif skill in POSES:
        if skill == 'stand':
            ask('posture', 'sit', 'sit down|take a seat on the floor')
        ask('posture', skill, dict(sit='sit down|take a seat on the floor|sit on the ground',
            lie='lie down|lie on your back|lie flat on the floor', stand='stand back up|get to your feet|stand upright',
            bend='bend forward|bend at the waist|bend over', crouch='crouch down|squat down|lower yourself into a crouch')[skill])
    elif skill == 'kick':
        fixture = 'kick'
        ask('kick','ball','kick the ball|give the ball a kick|use your foot to kick the green ball|send the ball rolling with your foot', 22)
    elif skill == 'blocked':
        fixture = 'blocked'
        ask('blocked','red','walk straight forward one metre|move a metre ahead without turning|walk a few steps straight ahead')
    elif skill == 'correction':
        fixture = 'view-red'
        ask('initial','red','walk over to the red sphere|go near the red sphere|approach the red sphere', 12,'')
        ask('approach','blue','change of plan, come to the blue triangle instead|actually, the blue triangle please, go there instead|stop going to red and walk to the blue triangle', 36,'Leo')
    elif skill == 'walk':
        direction = ('forward','backward','left','right')[i%4]
        ask('walk',direction, f'walk one metre {direction}|move {direction} by a metre|take a metre step {direction}')
    elif skill == 'turn':
        ask('turn',side,f'turn {side} ninety degrees|make a quarter turn to your {side}|rotate your body 90 degrees {side}')
    elif skill == 'look':
        direction = ('up','down')[i%2]
        ask('look',direction,f'look {direction}|tilt your head {direction}|point your eyes {direction}')
    elif skill == 'hand':
        ask('hand',side,f'look at your {side} hand|raise your {side} hand to see it|bring your {side} hand into view and look at it')
    elif skill == 'dual-hands':
        ask(skill,'both','raise both hands together|hold both hands up at the same time|lift your left and right hands together|raise both hands in unison')
    elif skill == 'eye-cover':
        fixture='approach'
        ask(skill,side,f'cover only your {side} eye with your {side} hand while looking at me|hold your {side} hand over your {side} eye and keep looking at me|look at me with your {side} eye covered by your {side} palm',19)
    elif skill == 'giver-ready':
        fixture='view-apple'
        ask('lift','apple','pick up the apple in your right hand|lift the apple with your right hand|take the apple in your right hand',51)
        ask(skill,'apple','walk over to me and keep the apple in your right hand|bring the apple near me and keep holding it in your right hand|come close while holding the apple in your right hand',35)
    elif skill == 'receiver-ready':
        fixture='approach'
        ask(skill,'right','come close to me and hold out your empty right hand|stand near me with your right hand open in front of you|walk up to me and extend your open right hand',39)
    elif skill == 'fingers':
        digit = ('thumb','index','middle','ring','little')[i//2]
        ask('fingers',side,f'bend only your {side} {digit} finger|curl your {side} {digit} finger and leave the rest open')
    elif skill == 'vision':
        k = ('red','blue','yellow')[i%3]
        fixture = 'view-'+k
        shape = LABELS[k].split()[-1]
        ask('vision',k,f'tell me the colour of the {shape} you can see|look at the {shape} and name its color|what colour is the {shape} in your view')
    else:
        mode, k = (skill.rsplit('-',1) if '-' in skill else
                   (skill,dict(draw='pen',wall='pen',erase='eraser',spray='spray',recovery='apple')[skill]))
        t = 'the '+NAMES[k]
        fixture = ('floor-'+k if mode=='pickup-floor' else 'ink' if skill=='erase'
                   else 'stand-ball' if mode=='pickup' and k=='ball' else 'view-'+k)
        ask('lift', k, f'pick up {t}|lift {t} and hold it|grab {t} and lift it|take {t} in your hands|pick {t} up and hold it', 51)
        if mode in ('store','retrieve'):
            ask('store', k, f'put {t} in your belt pocket|stow {t} in your pocket|pocket {t}', 23)
            if mode == 'retrieve':
                ask(mode, k, f'take {t} out of your pocket|retrieve {t} from your belt|pull {t} out of your pocket and hold it', 23)
        elif mode == 'carry':
            ask(mode, k, f'carry {t} a metre backwards|walk back one metre holding {t}|keep hold of {t} and take a metre step back', 18)
        elif mode in ('drop','recovery'):
            ask('drop',k,f'let go of {t}|drop {t} onto the ground|release {t}')
            if mode=='recovery':
                ask('lift',k,f'pick up {t} you just dropped|recover {t} from the floor|lift {t} again',51)
        elif mode == 'draw':
            ask(mode,k,'draw one circle on the whiteboard|use the pen to draw a circle on the board|make a round circle on the whiteboard',54)
        elif mode == 'erase':
            ask(mode,k,'erase the blue circle on the whiteboard|wipe the blue ink off the board|rub out the circle on the whiteboard',54)
        elif mode == 'wall':
            ask(mode,k,'draw a line on the egg wall away from the board|mark the curved wall with the pen|draw on the egg wall beside the board',45)
        elif mode == 'spray':
            ask(mode,k,'spray green paint on the curved egg wall|paint the wall with the spray can|spray the wall away from the whiteboard',45)
    return dict(id=f'{skill}/{i+1}',skill=skill,variation=i,fixture=fixture,steps=steps)


def position(a):
    return a['x'], a['z']


def observed(f):
    p, a = f['people'][:2]
    return dict(t=f['now'], xyz=position(a), player=position(p), angle=a['angle'], pitch=a['pitch'],
                joints=a['joints'], hands=a['hands'], visible=list(a['senses']['visible']),
                eyes={k:v.get('eyes','') for k,v in a['senses']['visible'].items()},
                blocked=a['senses'].get('blocked'), study=(a.get('study') or {}).get('status'),
                moving=bool(a.get('motion')), kick=bool(a.get('kick')),
                bodies={b['key']:b['p'] for b in f['physics']['bodies']},
                ink=len(f['physics'].get('ink', [])))


def holding(o, key):
    sides = [o['hands'][s] for s in ('left','right')]
    return sum(bool(h.get('grip') and h.get('holding') == key and h.get('pressure',0) > 0
                    and h.get('loadKg',0)>0) for h in sides) >= (2 if key=='ball' else 1)


def score(step, base, cur, f, memo):
    kind, key = step['kind'], step['target']
    x,z = (u-v for u,v in zip(cur['xyz'],base['xyz']))
    c,s = math.cos(base['angle']),math.sin(base['angle'])
    forward,right = z*c+x*s, z*s-x*c
    t = cur['t']
    hands = cur['hands']
    a = f['people'][1]
    ctx = a['brain'].get('context') or {}
    b0,b = base['bodies'].get(key),cur['bodies'].get(key)
    if kind in ('hearing','direct-far'):
        return (memo.get('input',False) and memo.get('delivery') and
                abs(memo['delivery']['range']-(7.9 if kind=='hearing' else 8.1))<.04)
    if kind == 'far-room':
        return (memo.get('delivery') and not memo.get('leaked') and t-base['t']>=5
                and memo.get('self',0)>=2 and abs(memo['delivery']['range']-8.1)<.04)
    if kind in ('impact','silent'):
        sounds = [e for e in ctx.get('sounds',[]) if 'rubber bounce' in str(e).lower()]
        if sounds:
            memo['bounce']=sounds
        if kind=='silent':
            return not memo.get('bounce') and t-base['t']>=5 and memo.get('self',0)>=2
        # Compare the model's relative age with the timestamp of the actual
        # impact journal entry, independent of when its answer arrived.
        return bool(memo.get('self') and any(
            'behind' in str(e).lower() and 0<=e[0]<10 and any(
                h['kind']=='sound' and h['text']==e[1] and
                abs((a['brain'].get('capturedAt') or 0)-h['at']-e[0])<.16
                for h in memo.get('history',[])) for e in sounds))
    if kind=='initial':
        return bool(cur['moving'] and math.hypot(x,z)>.1)
    if kind=='approach':
        target = cur['player'] if key=='You' else TARGETS[key]
        return (math.dist(cur['xyz'],target)<(1.65 if key in ('blue','yellow','red') else 1.45)
                and math.dist(base['xyz'],target)-math.dist(cur['xyz'],target)>.38
                and key in cur['visible'] and not cur['moving'])
    if kind=='walk':
        d = dict(forward=forward,backward=-forward,left=-right,right=right)[key]
        return .72<=d<=1.28 and math.hypot(x,z)-d<.05 and not cur['moving']
    if kind=='turn':
        d = (cur['angle']-base['angle']+math.pi)%(2*math.pi)-math.pi
        return abs(d-(-1 if key=='right' else 1)*math.pi/2)<.30 and not cur['moving']
    if kind=='look':
        return (cur['pitch']-base['pitch'])*(1 if key=='up' else -1)>.3
    if kind=='posture':
        return a['posture']==key and math.dist(cur['joints'][:3],POSES[key])<.12
    if kind=='vision':
        return key in ctx.get('senses',{}).get('visible',{}) and bool(re.search(r'\b'+key+r'\b',memo.get('reply',''),re.I))
    if kind=='hand':
        return (key+'Hand' in cur['visible'] and hands[key]['y']-base['hands'][key]['y']>.12
                and key+'Hand' in ctx.get('senses',{}).get('visible',{}))
    if kind=='dual-hands':
        for side in ('left','right'):
            if hands[side]['y']-base['hands'][side]['y']>.08:
                memo.setdefault(side+'Start',t)
        return (all(hands[side]['y']-base['hands'][side]['y']>.30 for side in ('left','right'))
                and abs(memo['leftStart']-memo['rightStart'])<=.25)
    if kind=='eye-cover':
        still='L' if key=='right' else 'R'
        h=hands[key]
        eye=(-.062 if key=='right' else .062,1.613,.148)
        near=math.dist(eye,(h['x'],h['y'],h['z']))<.18
        return (near and set(base['eyes'].get('You',''))==set('LR')
                and set(cur['eyes'].get('You',''))=={still}
                and set(ctx.get('senses',{}).get('visible',{}).get('You',{}).get('eyes',''))=={still}
                and abs(cur['angle']-base['angle'])<.18 and abs(a.get('neck',0))<.2
                and abs(cur['pitch'])<.32)
    if kind in ('giver-ready','receiver-ready'):
        h=hands['right']
        if kind=='giver-ready' and (not holding(cur,'apple') or h.get('holding')!='apple' or h.get('shared')):
            memo['lostGrip']=True
        if (not .73<=math.dist(cur['player'],cur['xyz'])<=1.52 or 'You' not in cur['visible']
                or cur['moving'] or a.get('kick') or a.get('path') or a['motor'].get('active')
                or (a.get('study') or {}).get('active') or math.dist(cur['joints'][:3],POSES['stand'])>.12):
            return False
        if kind=='giver-ready':
            return (holding(base,'apple') and not memo.get('lostGrip') and h['grip']
                    and math.dist(cur['xyz'],base['xyz'])>.45)
        return (not h.get('grip') and not h.get('holding') and max(h['fingers'])<.30
                and h['z']>.25 and h['y']>.92)
    if kind=='fingers':
        j = memo['variation']//2
        digits = hands[key]['fingers']
        return digits[j]-base['hands'][key]['fingers'][j]>.36 and max(digits[:j]+digits[j+1:])<.42
    if kind=='blocked':
        return bool(cur['blocked'] and 'shin' in cur['blocked'].lower() and forward>.03
                    and math.dist(cur['xyz'],TARGETS['red'])>=.985 and not cur['moving'])
    if kind=='kick':
        if cur['kick']:
            memo['swing']=t
        # A foot impact can last less than a 60 ms viewer interval. The
        # solver's own event is sampled inside the collision step.
        impact=next((event for event in a['brain'].get('trace',[]) if event['kind']=='kick'
                     and event['at']>base['t'] and 'foot impact' in event['detail']),None)
        if impact and not memo.get('kicked'):
            memo['kicked']=impact['at']
            memo['kickImpact']=impact
            memo['kickContact']=cur
        elif t-memo.get('swing',-99)<.55 and any(c['material']=='rubber' and c['part'].endswith('foot') for c in hands['contacts']):
            memo['kicked']=t
            memo['kickContact']=cur
        return bool(memo.get('kicked') and t-memo['kicked']<1.3 and math.dist(b0,b)>.26)
    if kind=='lift':
        return holding(cur,key) and b[1]>b0[1]+.055 and not (a.get('study') or {}).get('active')
    if kind=='carry':
        if not holding(cur,key):
            memo['lostGrip']=True
        return (holding(base,key) and not memo.get('lostGrip') and -.72>=forward>=-1.28
                and math.hypot(b[0]-b0[0],b[2]-b0[2])>.58 and not cur['moving'])
    pocket=hands.get('pocket',{}).get('item')
    if kind=='store':
        return (holding(base,key) and not holding(cur,key) and pocket==key and
                any(v['key']==key and v.get('pocket')=='Leo' for v in f['physics']['bodies']))
    if kind=='retrieve':
        return base['hands']['pocket']['item']==key and not pocket and holding(cur,key)
    if kind=='drop':
        return holding(base,key) and not holding(cur,key) and not pocket and b[1]<.21 and b0[1]-b[1]>.07
    return tool_score(kind,key,cur,f,memo)


def tool_score(kind,key,cur,f,memo):
    # Ink exists only after a solver contact / spray ray hit. Require simultaneous
    # tactile support too. Check covered area or geometry, never just inkVersion.
    rows = f['physics']['ink']
    new = rows[memo['seenRows']:]
    memo['seenRows']=len(rows)
    contact = ('trigger' if kind=='spray' else 'plaster' if kind=='wall' else 'board')
    event_type={'wall':'wall','draw':'stroke','spray':'spray'}.get(kind)
    last=memo.get('previousFrame',cur['t'])
    memo['previousFrame']=cur['t']
    event=next((ev for ev in f['people'][1]['brain'].get('trace',[])
                if ev['kind']==event_type and last<ev['at']<=cur['t']),None)
    if holding(cur,key) and (event or any(h.get('material')==contact and
            h.get('part','').endswith('index' if kind=='spray' else 'tool tip')
            for h in cur['hands']['contacts'])):
        mode,surface = dict(draw=(1,0),erase=(2,0),wall=(1,1),spray=(3,1))[kind]
        memo['contactRows'].extend(r for r in new if r[:2]==[surface,mode])
        if new:
            memo.setdefault('firstToolContact',cur)
            if event:
                memo.setdefault('effectEvent',event)
    marks=memo['contactRows']
    if not marks:
        return False
    points=[r[4:6] for r in marks]
    if kind=='spray':
        return True
    if kind=='wall':
        return max(math.dist(p,points[0]) for p in points)>=8
    if kind=='erase':
        seed = memo['seed']
        return bool(seed) and sum(any(math.dist(s[4:6],r[4:6])<=r[6] for r in marks)
                                  for s in seed)>=len(seed)*.92
    c = [(min(col)+max(col))/2 for col in zip(*points)]
    radii = [math.dist(p,c) for p in points]
    angles = {int((math.atan2(y-c[1],x-c[0])+math.pi)*8/math.pi)%16 for x,y in points}
    radius = statistics.mean(radii)
    return (radius>25 and len(angles)>=14 and statistics.pstdev(radii)/radius<.27 and
            math.dist(points[0],points[-1])<.62*radius)


def failed(memo, step):
    if memo.get('leaked'):
        return 'unexpected hearing'
    if memo.get('refusal'):
        return 'refusal'
    if memo.get('terminal'):
        return 'terminal physical failure'
    if memo.get('lostGrip'):
        return 'grip lost'
    if memo.get('mismatch'):
        return 'wrong interpretation'
    if step['kind']=='far-room' and not memo.get('delivery'):
        return 'room message delivery unverified'
    if step['kind'] in ('impact','silent','far-room'):
        return 'sensory evidence missing or inconsistent'
    if not memo.get('input'):
        return 'input unverified or timed out'
    if memo.get('motion'):
        return 'motion did not meet criterion'
    return 'no verified effect before timeout'


def validate(f):
    if f.get('solo')!='Leo' or f.get('paused') or f.get('rate')!=1:
        raise RuntimeError('Expected isolated solo Leo running at 1x')
    if f.get('challenge') or (f.get('exchange') or {}).get('active'):
        raise RuntimeError('Exercise or exchange active')
    a=f['people'][1]
    other=f['people'][2] if len(f['people'])>2 else None
    if 'Nia' in a['senses']['visible'] or (other and
            (other.get('brain',{}).get('busy') or math.hypot(*position(other))<20)):
        raise RuntimeError('Nia active or present')
    if not a['motor'].get('version'):
        raise RuntimeError('Missing retained motor skill')


def terminal(memo,step,a):
    """End at an explicit refusal or failed physical attempt with no retries pending."""
    if not memo.get('input') or a.get('motion') or a.get('path') or a.get('kick'):
        return False
    b=a['brain']
    if b.get('queued') or b.get('busy') or a['motor'].get('active') or (a.get('study') or {}).get('active'):
        return False
    if memo.get('refusal') and (b.get('action') or {}).get('type') in ('wait','stop','decline'):
        return True
    if step['kind'] in ('blocked','initial','impact','silent','far-room','hearing','direct-far'):
        return False
    # A preparatory move that failed is not conclusive evidence about the
    # requested effect. Check the corresponding final motor outcome only.
    expected={'lift':'pickup','draw':'draw_circle','erase':'erase_ink','carry':'walk',
              'giver-ready':'approach','receiver-ready':'approach'}.get(step['kind'],step['kind'])
    for h in reversed(memo.get('history',[])):
        if h['kind']!='outcome' or not h['text'].startswith(expected+' '):
            continue
        if re.search(r'grip lost|lost contact|no stable sight|too wide|cannot fit|no verified grip|'
                     r'could not get there|no room to step|repeated loss|time limit|contact interrupted|'
                     r'lost standing support|tool is not held|missed|blocked after|hand occupied', h['text'],re.I):
            memo['terminal']=h['text']
            return True
        break
    return False


class Room:
    def __init__(self, ws, log):
        self.ws,self.log,self.f=ws,log,None
        self.ink=[]

    async def frame(self):
        while True:
            f=await self.ws.receive_json(timeout=7)
            if f['type']=='offline':
                raise RuntimeError('Room offline')
            if f['type'] in ('frame','full'):
                validate(f)
                self.ink=f['physics'].setdefault('ink',self.ink)
                self.f=f
                return f

    async def reset(self, scope, **kw):
        old=self.f['session']
        await self.ws.send_json(dict(type='reset',scope=scope,**kw))
        async with asyncio.timeout(10):
            while True:
                f=await self.frame()
                if f['type']=='full' and f['session']>old:
                    return f

    async def run(self,case):
        f=await self.reset('room',fresh=True,fixture=case['fixture'],variation=case.get('layout',case['variation']))
        expected=[case['fixture'],case.get('layout',case['variation'])]
        if f.get('loadedFixture')!=expected:
            raise RuntimeError(f"Fixture missing before first command {expected}")
        if case['fixture']=='ink' and len(f['physics']['ink'])!=32:
            raise RuntimeError('Missing starting ink')
        session=f['session']
        start=time.monotonic()
        t0=f['now']
        results=[]
        for step in case['steps']:
            res=await self.observe(step,case,session)
            results.append(res)
            if not res['pass']:
                break
        elapsed=time.monotonic()-start
        speed=(self.f['now']-t0)/max(.001,elapsed)
        reason=results[-1]['reason']
        if elapsed>1.5 and not .85<=speed<=1.15:
            reason=reason or 'clock out of tolerance'
        return dict(event='result',id=case['id'],session=session,seconds=round(elapsed,3),
                    speed=round(speed,3),reason=reason,steps=results,**{'pass':not reason})

    async def observe(self,step,case,session):
        t0=time.monotonic()
        f=self.f
        base=observed(f)
        text,kind,target=step['text'],step['kind'],step['target']
        mode='private' if step['to'] else 'room'
        memo=dict(variation=case['variation'],seenRows=base['ink'],seed=f['physics']['ink'],
                  contactRows=[],decisions=[],history=[],input=False,previousFrame=base['t'])
        if text:
            await self.ws.send_json(dict(type='chat',to=step['to'],text=text))
        actual_commands=[]
        prev=f['people'][1]['brain']
        last=prev.get('receivedAt')
        serial=prev.get('historyCount',0)
        stable=None
        success=False
        cur=base
        threshold={'initial':0,'kick':0,'hearing':0,'direct-far':0,'impact':0,
                   'vision':0,'blocked':.1,'lift':.54,'retrieve':.6,'carry':.42,
                   'receiver-ready':1,'giver-ready':1}.get(kind,.32)
        self.log(dict(event='turn',id=case['id'],session=session,step=step,initial=base,wall=time.time()))
        while time.monotonic()-t0<step['seconds']:
            f=await self.frame()
            if f['session']!=session:
                raise RuntimeError('Unexpected session change')
            a=f['people'][1]
            b=a['brain']
            cur=observed(f)
            ctx=b.get('context') or {}
            action=b.get('action') or {}
            if text and not memo.get('delivery'):
                for m in f.get('log',[]):
                    if m['from']=='You' and m['text']==text and m.get('to','')==step['to'] and m['at']>=base['t']:
                        memo['delivery']=dict(message=m,range=math.dist(cur['player'],cur['xyz']))
                        break
            if b.get('receivedAt')!=last and b.get('receivedAt') is not None:
                last=b['receivedAt']
                if ctx.get('invitation') or ctx.get('mode')=='peer':
                    raise RuntimeError('Unexpected exercise or peer request')
                if ctx.get('mode')=='self' and (b.get('capturedAt') or 0)>=memo.get('delivery',{}).get('message',{}).get('at',base['t']):
                    memo['self']=memo.get('self',0)+1
                if text and ctx.get('message')==text and ctx.get('mode')==mode:
                    memo['input']=True
                    memo['decisionDelay']=round(time.monotonic()-t0,3)
                    if (action.get('type') in ('approach','pickup') and
                            kind in ('initial','approach','lift') and action.get('target')!=target):
                        memo['mismatch']=action
                if kind=='far-room' and text in json.dumps(ctx):
                    memo['leaked']=True
                d=dict(mode=ctx.get('mode'),input=ctx.get('message'),action=action,
                       captured=b.get('capturedAt'),received=last,latency=b.get('latency'),
                       frame=ctx.get('frameId'),speaker=ctx.get('speaker'),private=ctx.get('private'),
                       design=b.get('mode'),timings=b.get('timings'),review=bool(ctx.get('review')),
                       changes=ctx.get('changes'),
                       age=b.get('age'),sounds=ctx.get('sounds'),seen=list(ctx.get('senses',{}).get('visible',{})))
                actual_commands.append((d,cur))
                memo['decisions'].append(d)
                self.log(dict(event='decision',id=case['id'],session=session,decision=d,actual=cur))
            n=b.get('historyCount',0)-serial
            if n>0:
                serial+=n
                for h in b['history'][-n:]:
                    if h['kind'] not in ('chat','outcome','sound','error','feedback'):
                        continue
                    memo['history'].append(h)
                    if kind=='far-room' and text==h['text']:
                        memo['leaked']=True
                    if h['kind']=='chat' and h.get('from')=='Leo':
                        memo['reply']=h['text']
                        if memo['input'] and re.search(r"\b(no thanks|i refuse|i won't|rather not|prefer not|i decline)\b",h['text'],re.I):
                            memo['refusal']=h['text']
                        if re.search(r"\bi(?:(?: am|'m) (?:holding|carrying)| have |(?:'ve)? (?:grabbed|picked up))",h['text'],re.I):
                            for key in OBJECTS:
                                if key in h['text'].lower() and not holding(cur,key):
                                    sensed=ctx.get('senses',{})
                                    memo.setdefault('unsupportedClaims',[]).append(dict(text=h['text'],actual=cur,
                                        heldAtCapture=[sensed.get(side,{}).get('holding') for side in ('left','right')]))
            if cur['study']!=memo.get('lastStudy'):
                memo.setdefault('studyTransitions',[]).append([cur['t'],cur['study']])
                memo['lastStudy']=cur['study']
            if kind in ('lift','store','retrieve','drop','carry') and holding(cur,target):
                memo.setdefault('firstContact',cur)
            if cur['moving'] or cur['kick'] or (a.get('study') or {}).get('active'):
                memo['motion']=True
            eligible=memo['input'] or kind in ('far-room','impact','silent')
            if eligible and score(step,base,cur,f,memo):
                if stable is None:
                    stable=cur['t']
                    memo['firstEvidence']=cur
                if cur['t']-stable>=threshold:
                    success=True
                    break
            else:
                stable=None
            if memo.get('leaked') or (stable is None and terminal(memo,step,a)):
                memo['earlyStop']=True
                break
        if kind=='drop' and success:
            from training.evidence import released
            if not released(base,actual_commands,target,memo['firstEvidence']['t']):
                success=False
                memo['unverifiedRelease']=True
        from training.evidence import travel_evidence
        if success and not travel_evidence(kind,base,actual_commands,memo['firstEvidence']['t']):
            success=False
            memo['incidentalMotion']=True
        memo.pop('seed')
        memo['trace']=[e for e in self.f['people'][1]['brain'].get('trace',[]) if e['at']>=base['t']]
        return dict(kind=kind,reason=None if success else 'incidental movement' if memo.get('incidentalMotion') else ('unverified release' if memo.get('unverifiedRelease') else failed(memo,step)),
                    evidence=memo,final=cur,elapsed=round(time.monotonic()-t0,3),
                    timedOut=not success and not memo.get('earlyStop'),**{'pass':success})


def cases():
    return [trial(k,i) for i in range(10) for k in SKILLS]


def distribution(values):
    xs=sorted(x for x in values if isinstance(x,(float,int)) and math.isfinite(x))
    if not xs:
        return dict(n=0)
    return dict(n=len(xs),median=round(statistics.median(xs),3),
                p95=round(xs[math.ceil(.95*len(xs))-1],3))


def summary(rows):
    started={r['id'] for r in rows if r['event']=='start'}
    scores={r['id']:r for r in rows if r['event']=='result'}
    duplicate=(len(started)!=sum(r['event']=='start' for r in rows) or
               len(scores)!=sum(r['event']=='result' for r in rows))
    gate=not duplicate
    report={}
    for k in SKILLS:
        ids={f'{k}/{i}' for i in range(1,11)}
        attempts=len(ids & started)
        success=sum(scores.get(i,{}).get('pass',False) for i in ids)
        complete=attempts==10 and len(ids & scores.keys())==10
        qualifies=complete and success>=9
        gate=gate and qualifies
        if attempts:
            report[k]=dict(started=attempts,verified=success,complete=complete,qualifies=qualifies,
                           failures={i:scores.get(i,{}).get('reason','interrupted')
                                     for i in sorted(ids & started) if not scores.get(i,{}).get('pass')})
    steps=[s for result in scores.values() for s in result.get('steps',[])]
    evidence=[s['evidence'] for s in steps]
    decisions=[d for e in evidence for d in e['decisions']]
    metrics=dict(
        attemptedSteps=len(steps),decisions=len(decisions),
        decisionMs=distribution(d.get('latency') for d in decisions),
        observedAgeSeconds=distribution(d.get('age') for d in decisions),
        requestToDecisionSeconds=distribution(e.get('decisionDelay') for e in evidence),
        simulationRate=distribution(r.get('speed') for r in scores.values()),
        timeouts=sum(bool(s.get('timedOut')) for s in steps),
        explicitRefusalFlags=sum(bool(e.get('refusal')) for e in evidence),
        targetMismatchFlags=sum(bool(e.get('mismatch')) for e in evidence),
        possibleIncorrectClaims=sum(len(e.get('unsupportedClaims',[])) for e in evidence))
    return dict(pairingGate='eligible for review' if gate else 'closed',skills=len(SKILLS),
                duplicateTrials=duplicate,metrics=metrics,sets=report)


async def run(args,planned,rows,log):
    from aiohttp import ClientSession
    started={r['id'] for r in rows if r['event']=='start'}
    pending=[c for c in planned if c['id'] not in started and
             (not args.skill or c['skill'] in args.skill)]
    if args.count:
        pending=pending[:args.count]
    if not pending:
        return
    async with ClientSession() as client, client.ws_connect(
            f'http://127.0.0.1:{args.port}/sync',max_msg_size=32*1024**2) as ws:
        await ws.send_json({'type':'viewer'})
        room=Room(ws,log)
        async with asyncio.timeout(14):
            while (await room.frame())['type']!='full':
                pass
        for c in pending:
            if getattr(args,"check_next",None):
                await args.check_next(c)
            print('Starting',c['id'],c['steps'][0]['text'],flush=True)
            start=dict(event='start',id=c['id'],case=c,wall=time.time())
            log(start)
            rows.append(start)
            try:
                async with asyncio.timeout(28+sum(s['seconds'] for s in c['steps'])):
                    result=await room.run(c)
            except BaseException as exc:
                log(dict(event='result',id=c['id'],reason=f'{type(exc).__name__} {exc}',**{'pass':False}))
                raise
            log(result)
            rows.append(result)
            print(c['id'],result['reason'] or 'verified',result['seconds'],'seconds',result['speed'],'x',flush=True)


def offline_check(planned):
    """Synthetic sensor records exercise the scorer only. Never sent to a room."""
    from copy import deepcopy
    assert len({c['id'] for c in planned})==len(planned)==10*len(SKILLS)
    assert all(len(step['text'])<=340 for c in planned for step in c['steps'])
    hand=dict(x=.2,y=.70,z=.1,fingers=[0]*5)
    a=dict(x=0,z=0,angle=0,pitch=0,joints=[0,0,0,.13],posture='stand',motor={'version':1},
           hands=dict(left=hand.copy(),right=hand.copy(),contacts=[],pocket={'item':None}),
           senses={'visible':{'You':{'eyes':'LR'}}},brain={'context':{}},study=None)
    f=dict(people=[dict(x=0,z=2.5),a],now=0,solo='Leo',rate=1,
           physics=dict(ink=[],bodies=[dict(key=k,p=[0,.1,.6]) for k in OBJECTS]))
    validate(f)
    base=deepcopy(observed(f))
    for case in planned:
        for step in case['steps']:
            score(step,base,base,f,dict(variation=case['variation'],seenRows=0,contactRows=[]))
    def check(skill,memo=None,start=base):
        step=trial(skill,0)['steps'][-1]
        return score(step,start,observed(f),f,{} if memo is None else memo)
    h=a['hands']['right']
    m={}
    h['y']=1.22
    assert not check('dual-hands',m)
    f['now']=.38
    a['hands']['left']['y']=1.22
    assert not check('dual-hands',m) and check('dual-hands')
    h.update(x=-.06,y=1.61,z=.25)
    a['senses']['visible']['You']['eyes']='L'
    assert not check('eye-cover')
    a['brain']['context']={'senses':deepcopy(a['senses'])}
    assert check('eye-cover')
    h.update(z=.39,y=1.23)
    assert not check('eye-cover') and not check('receiver-ready')
    a['z']=1.25
    assert check('receiver-ready')
    h.update(grip=True,holding='apple',pressure=.7,loadKg=.19)
    start=deepcopy(observed(f))
    start['xyz']=(0,0)
    assert not check('receiver-ready') and check('giver-ready',start=start)
    h['shared']='other'
    assert not check('giver-ready',start=start)
    h.pop('shared')
    f['physics']['bodies'][0]['p'][1]=.39
    assert check('pickup-apple')
    h.pop('loadKg')
    assert not check('pickup-apple')
    m=dict(input=True,history=[dict(kind='outcome',text='pickup · Hand occupied')])
    pick=trial('pickup-apple',0)['steps'][0]
    assert terminal(m,pick,a)
    a['study']={'active':True}
    assert not terminal(m,pick,a)
    a['study']=None
    a['brain']['action']={'type':'wait'}
    assert terminal(dict(input=True,refusal='I refuse'),pick,a)
    rows=[dict(event=e,id=c['id'],**{'pass':c['variation']>0})
          for c in planned for e in ('start','result')]
    assert summary(rows)['pairingGate']=='eligible for review'
    rows[-1]['pass']=False
    assert summary(rows)['pairingGate']=='closed' and summary(rows[:-2])['pairingGate']=='closed'
    print(len(planned),'cases and offline scoring controls passed. No live results.')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--list',action='store_true')
    parser.add_argument('--check',action='store_true',help='Run offline scorer controls only')
    parser.add_argument('--summary',action='store_true')
    parser.add_argument('--port',type=int)
    parser.add_argument('--skill',action='append',choices=SKILLS)
    parser.add_argument('--count',type=int)
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    planned=cases()
    if args.check:
        offline_check(planned)
        return
    if args.list:
        print(json.dumps([c for c in planned if c['skill'] in args.skill] if args.skill else SKILLS,indent=2))
        return
    if not args.output:
        parser.error('--output required')
    rows=[]
    if args.output.exists():
        with args.output.open(encoding='utf8') as src:
            rows=[r for r in map(json.loads,src) if r.get('event') in ('manifest','start','result')]
    fingerprint=hashlib.sha256(json.dumps(planned,sort_keys=True).encode()).hexdigest()
    different=bool(rows and (rows[0].get('event')!='manifest' or rows[0].get('digest')!=fingerprint))
    if different and not args.summary:
        parser.error('Different test set. Preserve that report and select a fresh output.')
    if not args.summary:
        if args.port!=18743 or (args.count is not None and args.count<=0):
            parser.error('Use --port 18743 for the isolated room, --count must be positive')
        with args.output.open('a',encoding='utf8') as dst:
            def log(row):
                dst.write(json.dumps(row,ensure_ascii=False,separators=(',',':'))+'\n')
                dst.flush()
            if not rows:
                log(dict(event='manifest',digest=fingerprint,cases=planned))
            asyncio.run(run(args,planned,rows,log))
    report=summary(rows)
    if different:
        report.update(pairingGate='closed',reason='Report uses a different test set')
    print(json.dumps(report,indent=2))
    if args.summary and report['pairingGate']=='closed':
        raise SystemExit(1)


if __name__=='__main__':
    main()






