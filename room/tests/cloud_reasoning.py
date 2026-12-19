"""Live paired language probes. Distinct facts per resident, no injected answers."""
import argparse, asyncio, json, random, re, time
from pathlib import Path
import aiohttp
from cloud_live import frame, person

NAMES = ('Leo','Nia')
WORDS = 'cedar coral velvet mint indigo ruby lime quartz ivory ember willow ash maple plum birch oak gold navy jade zinc silver pine bay stone'.split()

def tasks(room, index, seed):
    words=WORDS.copy()
    random.Random(seed).shuffle(words)
    a,b=words[room*4+index*2:room*4+index*2+2]
    first,second=('circle','square') if (room+index)%2 else ('square','circle')
    pair=[a,b]
    yield 'binding', f'Remember our two badges. The {first} means {a}, the {second} means {b}. What word goes with the {second}? Reply with the word only.', b,pair
    yield 'recall', f'What word went with the other badge, the {first}? One word please.',a,pair
    yield 'revision', f'Which word goes with the {first} now if we swap the two badge meanings? Reply with that word alone.',b,pair
    yield 'followup', f'What word belongs to the {second} after our swap? One word please.',a,pair
    labels=['fox','owl','hare']
    random.Random(seed+room*2+index+1).shuffle(labels)
    x,y,z=labels
    yield 'order', f'Who is in the middle if the {y} arrived before the {z} but after the {x}? Just the animal please.', y,labels
    yield 'deduction', f'Which animal arrived last in that same story? Give just its name.',z,labels

def novel(room,index,seed):
    rng=random.Random(seed+room*20+index)
    people=rng.sample('Ana Mira Jasper Tessa Felix Noah Kai Ada Drew Hana'.split(),2)
    drinks=rng.sample('milk cocoa soda lemonade juice water coffee tea'.split(),2)
    places=rng.sample('park shop beach museum school theater station library'.split(),3)
    a,b=people
    first,second=drinks
    yield 'binding',f'Which drink did {a} order? {b} ordered {second} and {a} ordered {first}. Just the drink.',first,drinks
    yield 'recall',f'Who ordered {second}? Just the name.',b.lower(),[s.lower() for s in people]
    yield 'revision',f'What will {b} drink if they trade drinks with {a}? Give one word.',first,drinks
    yield 'followup',f'What drink does {a} have after that trade? Just the drink.',second,drinks
    x,y,z=places
    yield 'order',f'Where did I end up? I left the {x} for the {y}, then went to the {z}. Just the place.',z,places
    yield 'deduction',f'Where was I immediately before the {z} in that trip? Just the place.',y,places

async def run(room,out,seed,generalize=False):
    data=dict(room=room,seed=seed,answers=[],public=[],errors=[])
    async with aiohttp.ClientSession() as c,c.ws_connect(f'http://127.0.0.1:{18800+room}/sync',max_msg_size=33554432) as ws:
        try:
            await ws.send_json(dict(type='viewer'))
            x=await frame(ws)
            old=x['session']
            await ws.send_json(dict(type='pause',value=False))
            # A room-only reset preserves both minds in a paired session.
            await ws.send_json(dict(type='reset',scope='all'))
            async with asyncio.timeout(14):
                while old>=x['session'] or x['type']!='full':x=await frame(ws)
            data['session']=x['session']
            generate=novel if generalize else tasks
            for pair in zip(*(generate(room,i,seed) for i in range(2))):
                t=time.monotonic()
                records={}
                for name,(kind,msg,expected,choices) in zip(NAMES,pair):
                    record=dict(name=name,kind=kind,msg=msg,expected=expected,choices=choices,correct=False)
                    records[name]=record
                    data['answers'].append(record)
                    await ws.send_json(dict(type='chat',to=name,text=msg))
                while time.monotonic()-t<12 and not all('seconds' in r for r in records.values()):
                    x=await frame(ws)
                    for name,r in records.items():
                        b=person(x,name)['brain']
                        if 'seconds' in r or b.get('context',{}).get('message')!=r['msg']: continue
                        r['seconds']=round(time.monotonic()-t,2)
                        r['reply']=next((e['text'] for e in reversed(x['log']) if e.get('from')==name
                           and e.get('to')==name and e.get('at')==b['receivedAt']), '')
                        hits=set(re.findall(r'\b[a-z]+\b',r['reply'].lower())) & set(r['choices'])
                        r['correct']=hits=={r['expected']}
            # Address just one housemate aloud. The other must hear the first one
            # directly. The operator's message alone cannot start a peer turn.
            speaker,listener=NAMES[::1 if room%2==0 else -1]
            topic=('color','animal','season','fruit','song','hobby')[room]
            if generalize:topic=('flower','drink','sport','dessert','book','snack')[room]
            msg=f'{speaker}, please ask {listener} out loud what their favorite {topic} is.'
            data.update(speaker=speaker,listener=listener,topic=topic,prompt=msg)
            serial=x['serial']
            await ws.send_json(dict(type='chat',text=msg))
            t=time.monotonic()
            while time.monotonic()-t<16:
                x=await frame(ws)
                for e in x['log']:
                    if e['id']<=serial:continue
                    serial=e['id']
                    if e.get('to') or e['from'] not in NAMES:continue
                    b=person(x,e['from'])['brain']
                    ctx=b.get('context') or {}
                    data['public'].append(dict(name=e['from'],text=e['text'],mode=ctx.get('mode'),heard=ctx.get('message'),
                        address=ctx.get('address'),direct=b['receivedAt']==e['at'],seconds=round(time.monotonic()-t,2)))
                if any(e['name']==listener and e['direct'] and e['mode']=='peer' for e in data['public']): break
        except Exception as exc:
            data['errors'].append(repr(exc))
        finally:
            await ws.send_json(dict(type='pause',value=True))
            (out/f'room{room}.json').write_text(json.dumps(data,indent=2))
            print(room,sum(r['correct'] for r in data['answers']),len(data['answers']),data['public'],data['errors'],flush=True)

async def main():
    p=argparse.ArgumentParser()
    p.add_argument('out',type=Path)
    p.add_argument('--seed',type=int,default=728)
    p.add_argument('--generalize',action='store_true')
    args=p.parse_args()
    args.out.mkdir(parents=True,exist_ok=False)
    await asyncio.gather(*(run(room,args.out,args.seed,args.generalize) for room in range(6)))

if __name__=='__main__':asyncio.run(main())
